const PHONE_NUMBER_ID = "1413821271824487";

function secretKey(): string {
  const keys = Deno.env.get("SUPABASE_SECRET_KEYS");
  return keys ? (JSON.parse(keys).default ?? "") : (Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "");
}

function same(a: Uint8Array, b: Uint8Array): boolean {
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  return diff === 0;
}

async function rpc(name: string, args: Record<string, unknown>, key: string): Promise<void> {
  const response = await fetch(`${Deno.env.get("SUPABASE_URL")}/rest/v1/rpc/${name}`, {
    method: "POST", headers: { apikey: key, "content-type": "application/json" }, body: JSON.stringify(args),
  });
  if (!response.ok) throw new Error(`rpc_${name}_${response.status}`);
}

Deno.serve(async (request: Request) => {
  if (request.method === "GET") {
    const url = new URL(request.url);
    const expected = Deno.env.get("META_WEBHOOK_VERIFY_TOKEN") ?? "";
    const supplied = url.searchParams.get("hub.verify_token") ?? "";
    if (expected && url.searchParams.get("hub.mode") === "subscribe" &&
      same(new TextEncoder().encode(expected), new TextEncoder().encode(supplied))) {
      return new Response(url.searchParams.get("hub.challenge") ?? "");
    }
    return new Response("Forbidden", { status: 403 });
  }
  if (request.method !== "POST") return new Response("Method not allowed", { status: 405 });
  const appSecret = Deno.env.get("META_APP_SECRET");
  const key = secretKey();
  if (!appSecret || !key) return new Response("Not configured", { status: 503 });
  const raw = await request.arrayBuffer();
  const signature = request.headers.get("x-hub-signature-256") ?? "";
  if (!/^sha256=[0-9a-f]{64}$/i.test(signature)) return new Response("Forbidden", { status: 403 });
  const hmacKey = await crypto.subtle.importKey("raw", new TextEncoder().encode(appSecret),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const expected = new Uint8Array(await crypto.subtle.sign("HMAC", hmacKey, raw));
  const received = new Uint8Array(signature.slice(7).match(/../g)!.map((hex) => parseInt(hex, 16)));
  if (!same(expected, received)) return new Response("Forbidden", { status: 403 });
  try {
    const event = JSON.parse(new TextDecoder().decode(raw));
    for (const entry of event.entry ?? []) for (const change of entry.changes ?? []) {
      if (change.field !== "messages" || change.value?.metadata?.phone_number_id !== PHONE_NUMBER_ID) continue;
      for (const status of change.value.statuses ?? []) {
        const state = String(status.status ?? "");
        const phone = String(status.recipient_id ?? "").replace(/\D/g, "");
        const id = String(status.id ?? "");
        if (!["sent", "delivered", "read", "failed"].includes(state) || !id || !phone) continue;
        const args = { p_message_id: id, p_status: state, p_phone: phone,
          p_error_code: status.errors?.[0]?.code ? String(status.errors[0].code) : null };
        await rpc("record_whatsapp_delivery", args, key);
        await rpc("record_booking_whatsapp_delivery", args, key);
      }
      for (const message of change.value.messages ?? []) {
        const body = String(message.text?.body ?? "").trim();
        const phone = String(message.from ?? "").replace(/\D/g, "");
        if (/^(stop|unsubscribe|opt out)$/i.test(body) && /^91[6-9][0-9]{9}$/.test(phone)) {
          await rpc("suppress_whatsapp_recipient", { p_phone: phone }, key);
        }
      }
    }
    return new Response("OK");
  } catch (error) {
    console.error("whatsapp_webhook_failed", error instanceof Error ? error.message : "unknown");
    return new Response("Processing failed", { status: 500 });
  }
});
