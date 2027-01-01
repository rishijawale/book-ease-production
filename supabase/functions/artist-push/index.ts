import { createClient } from "npm:@supabase/supabase-js@2";
import { buildPushPayload } from "npm:@block65/webcrypto-web-push@2.0.0";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
};
const reply = (data: unknown, status = 200) => Response.json(data, { headers, status });
async function config() {
  const { data } = await db.from("push_config").select("*").single().throwOnError();
  if (data.vapid) return data;
  const pair = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, [
    "sign",
    "verify",
  ]);
  const privateKey = (await crypto.subtle.exportKey("jwk", pair.privateKey)).d;
  const raw = await crypto.subtle.exportKey("raw", pair.publicKey);
  const publicKey = btoa(String.fromCharCode(...new Uint8Array(raw)))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
  await db
    .from("push_config")
    .update({ vapid: { publicKey, privateKey, subject: "mailto:bookease.live@gmail.com" } })
    .eq("singleton", true)
    .is("vapid", null)
    .throwOnError();
  return (await db.from("push_config").select("*").single().throwOnError()).data;
}
function validEndpoint(value: string) {
  try {
    const u = new URL(value);
    return (
      value.length < 2048 &&
      u.protocol === "https:" &&
      !u.username &&
      !u.password &&
      !u.port &&
      ["fcm.googleapis.com", "web.push.apple.com", "updates.push.services.mozilla.com"].includes(
        u.hostname,
      )
    );
  } catch {
    return false;
  }
}
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers });
  if (req.method !== "POST") return reply({ error: "POST required" }, 405);
  try {
    const secret = req.headers.get("x-push-secret");
    if (secret) {
      const { data } = await db.from("push_config").select("*").single().throwOnError();
      if (secret !== data.secret) return reply({ error: "Forbidden" }, 403);
      const { data: jobs } = await db.rpc("claim_push").throwOnError();
      let accepted = 0;
      for (let i = 0; i < jobs.length; i += 8) {
        await Promise.all(
          jobs.slice(i, i + 8).map(async (job: (typeof jobs)[number]) => {
            const { device_id, booking_id, kind, due, endpoint, keys } = job;
            let status = 0;
            try {
              if (!validEndpoint(endpoint)) return;
              const payload = await buildPushPayload(
                {
                  data: JSON.stringify({ kind, tag: booking_id + "-" + kind }),
                  options: { ttl: 300 },
                },
                { endpoint, keys, expirationTime: null },
                data.vapid,
              );
              const res = await fetch(endpoint, {
                ...payload,
                redirect: "error",
                signal: AbortSignal.timeout(7000),
              });
              status = res.status;
              await res.body?.cancel();
            } catch {
              return;
            }
            if (status === 404 || status === 410) {
              await db.from("push_devices").delete().eq("id", device_id).throwOnError();
            } else if (status >= 200 && status < 300) {
              await db
                .from("push_dispatch")
                .update({ retry_at: null })
                .match({ device_id, booking_id, kind, due })
                .throwOnError();
              accepted++;
            }
          }),
        );
      }
      return reply({ claimed: jobs.length, accepted });
    }
    const token = req.headers.get("authorization")?.match(/^Bearer (.+)$/i)?.[1];
    if (!token) return reply({ error: "Sign in required" }, 401);
    const {
      data: { user },
    } = await db.auth.getUser(token);
    if (!user) return reply({ error: "Sign in required" }, 401);
    const { action, endpoint, keys } = await req.json();
    if (action === "status") {
      const { vapid } = await config();
      const enabled =
        endpoint &&
        validEndpoint(endpoint) &&
        (
          await db
            .from("push_devices")
            .select("id")
            .match({ user_id: user.id, endpoint })
            .maybeSingle()
            .throwOnError()
        ).data;
      return reply({ publicKey: vapid.publicKey, enabled: !!enabled });
    }
    if (!validEndpoint(endpoint)) return reply({ error: "Unsupported push service" }, 400);
    if (action === "disable") {
      await db.from("push_devices").delete().match({ user_id: user.id, endpoint }).throwOnError();
      return reply({ enabled: false });
    }
    if (
      action !== "enable" ||
      !/^B[\w-]{86}$/.test(keys?.p256dh) ||
      !/^[-\w]{22}$/.test(keys?.auth)
    )
      return reply({ error: "Invalid subscription" }, 400);
    const { count } = await db
      .from("push_devices")
      .select("id", { head: true, count: "exact" })
      .eq("user_id", user.id)
      .throwOnError();
    if ((count ?? 0) >= 10) return reply({ error: "Device limit reached" }, 409);
    const { error } = await db
      .from("push_devices")
      .insert({ user_id: user.id, endpoint, keys: { auth: keys.auth, p256dh: keys.p256dh } });
    if (error) return reply({ error: "Could not register device" }, 409);
    return reply({ enabled: true });
  } catch {
    return reply({ error: "Push service unavailable" }, 500);
  }
});
