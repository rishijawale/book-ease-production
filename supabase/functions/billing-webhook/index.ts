// Receives Cashfree Subscriptions webhooks. Verifies the HMAC signature over
// the unmodified request body, then hands the event to the database, which
// records it idempotently and applies the subscription transition atomically.

function secretKey(): string {
  const keys = Deno.env.get("SUPABASE_SECRET_KEYS");
  return keys ? (JSON.parse(keys).default ?? "") : (Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "");
}

function same(a: Uint8Array, b: Uint8Array): boolean {
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  return diff === 0;
}

function decodeBase64(value: string): Uint8Array {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function timestampIsFresh(value: string): boolean {
  if (!value) return false;
  let millis: number;
  if (/^\d+$/.test(value)) {
    const numeric = Number(value);
    millis = numeric > 1e12 ? numeric : numeric * 1000;
  } else {
    millis = Date.parse(value);
  }
  if (!Number.isFinite(millis)) return false;
  // Cashfree recommends a short window to limit replay; duplicates are also
  // deduplicated by event key in the database.
  return Math.abs(Date.now() - millis) <= 10 * 60 * 1000;
}

async function eventKey(type: string, payload: Record<string, unknown>): Promise<string> {
  const data = (payload?.data ?? {}) as Record<string, unknown>;
  const details = (data.subscription_details ?? {}) as Record<string, unknown>;
  const auth = (data.authorization_details ?? {}) as Record<string, unknown>;
  const parts = [
    type,
    payload?.event_time ?? "",
    data.subscription_id ?? details.subscription_id ?? "",
    data.cf_subscription_id ?? details.cf_subscription_id ?? "",
    data.payment_id ?? auth.payment_id ?? "",
    data.cf_payment_id ?? "",
    data.payment_type ?? "",
    data.payment_status ?? "",
    details.subscription_status ?? "",
    auth.authorization_status ?? "",
    data.payment_amount ?? "",
  ].map((value) => String(value ?? ""));
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(parts.join("|")));
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

async function rpc<T>(name: string, args: Record<string, unknown>, key: string): Promise<T> {
  const base = Deno.env.get("SUPABASE_URL");
  if (!base) throw new Error("missing_supabase_url");
  const response = await fetch(`${base}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers: { apikey: key, "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify(args),
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`rpc_${name}_${response.status}:${text.slice(0, 300)}`);
  return (text ? JSON.parse(text) : null) as T;
}

Deno.serve(async (request: Request) => {
  if (request.method === "GET" || request.method === "HEAD") {
    return new Response(request.method === "HEAD" ? null : "OK", { status: 200 });
  }
  if (request.method !== "POST") return new Response("Method not allowed", { status: 405 });

  let key = "";
  try {
    key = secretKey();
  } catch {
    return new Response("Not configured", { status: 503 });
  }
  const webhookSecret =
    Deno.env.get("CASHFREE_SUBSCRIPTION_WEBHOOK_SECRET") ?? Deno.env.get("CASHFREE_WEBHOOK_SECRET") ?? "";
  if (!webhookSecret || !key) return new Response("Not configured", { status: 503 });

  // Capture the unmodified body before any parsing for signature verification.
  const rawBytes = new Uint8Array(await request.arrayBuffer());
  const rawBody = new TextDecoder("utf-8").decode(rawBytes);
  const signature = request.headers.get("x-webhook-signature") ?? "";
  const timestamp = request.headers.get("x-webhook-timestamp") ?? "";
  if (!signature || !timestamp || !timestampIsFresh(timestamp)) {
    return new Response("Forbidden", { status: 403 });
  }

  let received: Uint8Array;
  try {
    received = decodeBase64(signature);
  } catch {
    return new Response("Forbidden", { status: 403 });
  }
  const hmacKey = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(webhookSecret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const expected = new Uint8Array(
    await crypto.subtle.sign("HMAC", hmacKey, new TextEncoder().encode(timestamp + rawBody)),
  );
  if (!same(expected, received)) return new Response("Forbidden", { status: 403 });

  try {
    const payload = JSON.parse(rawBody) as Record<string, unknown>;
    const type = typeof payload?.type === "string" ? payload.type : "";
    if (!type) return new Response("Invalid payload", { status: 400 });
    const keyForEvent = await eventKey(type, payload);
    const result = await rpc("billing_handle_webhook_event", {
      p_event_key: keyForEvent,
      p_event_type: type,
      p_payload: payload,
    }, key);
    return new Response(JSON.stringify({ ok: true, result }), {
      status: 200,
      headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
    });
  } catch (error) {
    // Returning 500 lets Cashfree retry. The database transaction rolls back
    // the recorded event when processing fails, so a retry is processed again.
    console.error("billing_webhook_failed", error instanceof Error ? error.message : "unknown");
    return new Response("Processing failed", { status: 500 });
  }
});
