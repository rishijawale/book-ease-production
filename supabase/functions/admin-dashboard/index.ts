// Platform operations. Every read and write requires a validated Supabase admin session.
const allowedOrigins = new Set([
  "https://bookease.live",
  "https://www.bookease.live",
  "https://book-ease-production.rushikeshjawale2006.workers.dev",
  "http://localhost:3000",
  "http://localhost:5173",
]);

function serviceKey(): string {
  const keys = Deno.env.get("SUPABASE_SECRET_KEYS");
  if (keys) return (JSON.parse(keys) as { default?: string }).default ?? "";
  return Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
}

function respond(request: Request, status: number, data: unknown): Response {
  const origin = request.headers.get("origin") ?? "";
  const headers = new Headers({ "content-type": "application/json", "cache-control": "no-store" });
  if (allowedOrigins.has(origin)) {
    headers.set("access-control-allow-origin", origin);
    headers.set("vary", "Origin");
    headers.set(
      "access-control-allow-headers",
      "authorization, apikey, content-type, x-client-info",
    );
    headers.set("access-control-allow-methods", "GET, POST, OPTIONS");
  }
  return new Response(JSON.stringify(data), { status, headers });
}

async function readRows<T>(base: string, key: string, path: string): Promise<T[]> {
  const response = await fetch(`${base}/rest/v1/${path}`, {
    headers: { apikey: key, accept: "application/json" },
  });
  if (!response.ok) throw new Error(`database_read_${response.status}`);
  return (await response.json()) as T[];
}

async function artistContacts(
  base: string,
  key: string,
): Promise<
  Array<{
    user_id: string;
    email: string | null;
    phone: string | null;
  }>
> {
  const response = await fetch(`${base}/rest/v1/rpc/admin_artist_contacts`, {
    method: "POST",
    headers: { apikey: key, "content-type": "application/json" },
    body: "{}",
  });
  if (!response.ok) throw new Error(`contacts_read_${response.status}`);
  return await response.json();
}

async function effectivePlan(base: string, key: string, userId: string): Promise<string> {
  const response = await fetch(`${base}/rest/v1/rpc/get_user_entitlement`, {
    method: "POST",
    headers: { apikey: key, "content-type": "application/json" },
    body: JSON.stringify({ p_user_id: userId }),
  });
  if (!response.ok) throw new Error(`entitlement_read_${response.status}`);
  const result = (await response.json()) as { plan?: string; effective_plan?: string };
  return result.effective_plan ?? result.plan ?? "unknown";
}

type Profile = {
  id: string;
  business_name: string | null;
  owner_name: string | null;
  slug: string | null;
  city: string | null;
  email?: string | null;
  phone?: string | null;
  created_at: string;
  effective_plan?: string;
};
type Subscription = {
  user_id: string;
  plan_id: string | null;
  status: string;
  current_period_end: string | null;
  cashfree_subscription_status: string | null;
  last_payment_at: string | null;
  last_payment_error: string | null;
};
type Booking = {
  id: string;
  user_id: string;
  booking_date: string;
  status: string;
  created_at: string;
};
type Message = {
  id: string;
  user_id: string;
  booking_id: string | null;
  recipient_role: string;
  event_type: string;
  status: string;
  error_code: string | null;
  updated_at: string;
};
type Order = {
  id: string;
  user_id: string;
  status: string;
  amount_paise: number;
  created_at: string;
};
type Grant = {
  user_id: string;
  expires_at: string;
  reason: string;
  revoked_at: string | null;
};
type Note = {
  id: string;
  artist_id: string;
  body: string;
  created_at: string;
};
type Activity = {
  id: string;
  artist_id: string;
  action: string;
  details: Record<string, unknown>;
  created_at: string;
};

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return respond(request, 200, {});
  if (request.method !== "GET" && request.method !== "POST")
    return respond(request, 405, { error: "method_not_allowed" });
  const base = Deno.env.get("SUPABASE_URL") ?? "";
  let key = "";
  try {
    key = serviceKey();
  } catch {
    /* fail closed */
  }
  if (!base || !key) return respond(request, 503, { error: "server_not_configured" });
  const authorization = request.headers.get("authorization") ?? "";
  if (!authorization.startsWith("Bearer "))
    return respond(request, 401, { error: "sign_in_required" });
  const token = authorization.slice(7);
  const userResponse = await fetch(`${base}/auth/v1/user`, {
    headers: { apikey: key, authorization: `Bearer ${token}` },
  });
  if (!userResponse.ok) return respond(request, 401, { error: "invalid_session" });
  const user = (await userResponse.json()) as { id?: string };
  if (!user.id) return respond(request, 401, { error: "invalid_session" });
  try {
    const admins = await readRows<{ user_id: string }>(
      base,
      key,
      `platform_admins?select=user_id&user_id=eq.${encodeURIComponent(user.id)}&limit=1`,
    );
    if (admins.length !== 1) return respond(request, 403, { error: "admin_only" });
    if (request.method === "GET" && new URL(request.url).searchParams.get("mode") === "health") {
      const token = Deno.env.get("META_WHATSAPP_ACCESS_TOKEN");
      const mode =
        Deno.env.get("CASHFREE_ENV")?.trim().toLowerCase() === "production"
          ? "production"
          : "sandbox";
      const client = Deno.env.get("CASHFREE_CLIENT_ID");
      const secret = Deno.env.get("CASHFREE_CLIENT_SECRET");
      const [sub] = await readRows<{
        cashfree_subscription_id: string;
        cashfree_subscription_status: string;
      }>(
        base,
        key,
        "subscriptions?select=cashfree_subscription_id,cashfree_subscription_status&cashfree_subscription_id=not.is.null&order=updated_at.desc&limit=1",
      );
      async function meta(path: string) {
        if (!token) return null;
        try {
          const r = await fetch("https://graph.facebook.com/v25.0/" + path, {
            headers: { Authorization: "Bearer " + token },
            signal: AbortSignal.timeout(7000),
            redirect: "error",
          });
          return r.ok ? await r.json() : null;
        } catch {
          return null;
        }
      }
      async function compare() {
        if (!client || !secret) return "Credentials missing";
        if (!sub) return "No subscription to compare";
        try {
          const r = await fetch(
            (mode === "production" ? "https://api.cashfree.com" : "https://sandbox.cashfree.com") +
              "/pg/subscriptions/" +
              encodeURIComponent(sub.cashfree_subscription_id),
            {
              headers: {
                "x-client-id": client,
                "x-client-secret": secret,
                "x-api-version": "2026-01-01",
              },
              signal: AbortSignal.timeout(7000),
              redirect: "error",
            },
          );
          if (!r.ok) return "Check failed (" + r.status + ")";
          const status = (await r.json()).subscription_status;
          return status && status === sub.cashfree_subscription_status
            ? "Latest subscription matches"
            : "Latest subscription needs review";
        } catch {
          return "Provider unavailable";
        }
      }
      const [phone, list, billing] = await Promise.all([
        meta("1413821271824487?fields=name_status,quality_rating"),
        meta("1647669126563688/message_templates?fields=name,status,language&limit=100"),
        compare(),
      ]);
      return respond(request, 200, {
        mode,
        billing,
        sender: phone?.name_status ?? "Unavailable",
        templates:
          list?.data?.map((t: { name: string; language: string; status: string }) => ({
            name: t.name,
            language: t.language,
            status: t.status,
          })) ?? [],
      });
    }
    if (request.method === "POST") {
      let input: { artist_id?: string; action?: string; payload?: Record<string, unknown> };
      try {
        input = await request.json();
      } catch {
        return respond(request, 400, { error: "invalid_json" });
      }
      if (!input.artist_id || !input.action || !/^[0-9a-f-]{36}$/i.test(input.artist_id))
        return respond(request, 400, { error: "invalid_action" });
      const allowedActions = new Set([
        "grant_solo",
        "revoke_solo",
        "business_name",
        "owner_name",
        "city",
        "add_note",
      ]);
      if (!allowedActions.has(input.action))
        return respond(request, 400, { error: "unsupported_action" });
      const result = await fetch(`${base}/rest/v1/rpc/admin_manage_artist`, {
        method: "POST",
        headers: { apikey: key, "content-type": "application/json" },
        body: JSON.stringify({
          p_actor: user.id,
          p_artist: input.artist_id,
          p_action: input.action,
          p_payload: input.payload ?? {},
        }),
      });
      if (!result.ok) {
        const details = (await result.json().catch(() => ({}))) as { message?: string };
        return respond(request, 400, { error: details.message ?? "action_failed" });
      }
      return respond(request, 200, { ok: true });
    }
    if (new URL(request.url).searchParams.get("mode") === "access")
      return respond(request, 200, { admin: true });
    const [artists, subscriptions, bookings, messages, orders, grants, notes, activity, contacts] =
      await Promise.all([
        readRows<Profile>(
          base,
          key,
          "profiles?select=id,business_name,owner_name,city,slug,created_at&order=created_at.desc&limit=100",
        ),
        readRows<Subscription>(
          base,
          key,
          "subscriptions?select=user_id,plan_id,status,current_period_end,cashfree_subscription_status,last_payment_at,last_payment_error&limit=100",
        ),
        readRows<Booking>(
          base,
          key,
          "bookings?select=id,user_id,booking_date,status,created_at&order=created_at.desc&limit=50",
        ),
        readRows<Message>(
          base,
          key,
          "whatsapp_reminder_jobs?select=id,user_id,booking_id,recipient_role,event_type,status,error_code,updated_at&order=updated_at.desc&limit=50",
        ),
        readRows<Order>(
          base,
          key,
          "billing_orders?select=id,user_id,status,amount_paise,created_at&order=created_at.desc&limit=50",
        ),
        readRows<Grant>(
          base,
          key,
          "admin_complimentary_access?select=user_id,expires_at,reason,revoked_at&limit=100",
        ),
        readRows<Note>(
          base,
          key,
          "admin_artist_notes?select=id,artist_id,body,created_at&order=created_at.desc&limit=100",
        ),
        readRows<Activity>(
          base,
          key,
          "admin_activity?select=id,artist_id,action,details,created_at&order=created_at.desc&limit=50",
        ),
        artistContacts(base, key),
      ]);
    const contactById = new Map(contacts.map((row) => [row.user_id, row]));
    const plans = await Promise.all(artists.map((artist) => effectivePlan(base, key, artist.id)));
    artists.forEach((artist, index) => {
      artist.effective_plan = plans[index];
      artist.email = contactById.get(artist.id)?.email ?? null;
      artist.phone = contactById.get(artist.id)?.phone ?? null;
    });
    return respond(request, 200, {
      artists,
      subscriptions,
      bookings,
      messages,
      orders,
      grants,
      notes,
      activity,
      generated_at: new Date().toISOString(),
    });
  } catch (error) {
    console.error("admin_dashboard_failed", error instanceof Error ? error.message : "unknown");
    return respond(request, 503, { error: "admin_data_unavailable" });
  }
});
