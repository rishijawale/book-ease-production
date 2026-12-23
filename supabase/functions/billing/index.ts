// BookEase billing API: creates Cashfree subscription mandates, syncs status
// from Cashfree and cancels at period end. The caller must present a Supabase
// user access token; all database writes go through service-role RPCs.

const CASHFREE_API_VERSION = "2026-01-01";
const DEFAULT_ORIGINS = ["https://book-ease-production.rushikeshjawale2006.workers.dev"];
const TERMINAL_CASHFREE_STATUSES = new Set([
  "CANCELLED",
  "CUSTOMER_CANCELLED",
  "LINK_EXPIRED",
  "EXPIRED",
  "COMPLETED",
  "CARD_EXPIRED",
]);

type CashfreeMode = "sandbox" | "production";
type CashfreeConfig = {
  baseUrl: string;
  mode: CashfreeMode;
  clientId: string;
  clientSecret: string;
};
type AuthedUser = {
  id: string;
  email?: string;
  phone?: string;
  user_metadata?: Record<string, unknown>;
};
type PlanRow = {
  id: string;
  name: string;
  price_paise: number;
  billing_interval: "none" | "month" | "year";
  cashfree_plan_name: string | null;
  active: boolean;
};
type SubscriptionRow = {
  user_id: string;
  plan_id: string | null;
  status: string;
  current_period_end: string | null;
  charges_applied: number;
  cancel_at_period_end: boolean;
  cashfree_subscription_id: string | null;
  cashfree_cf_subscription_id: string | null;
  cashfree_subscription_status: string | null;
  last_status_event_at: string | null;
  trial_ends_at: string | null;
};
type CfSubscription = {
  subscription_id?: string;
  cf_subscription_id?: string;
  subscription_session_id?: string;
  subscription_status?: string;
  next_schedule_date?: string | null;
  authorization_details?: Record<string, unknown> | null;
};
type CfResult<T> = { ok: boolean; status: number; data: T | null; message?: string };

function serviceKey(): string {
  const keys = Deno.env.get("SUPABASE_SECRET_KEYS");
  if (keys) {
    const parsed = JSON.parse(keys) as { default?: string };
    if (parsed.default) return parsed.default;
  }
  return Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
}

function cashfreeConfig(): CashfreeConfig | null {
  const clientId = (Deno.env.get("CASHFREE_CLIENT_ID") ?? "").trim();
  const clientSecret = (Deno.env.get("CASHFREE_CLIENT_SECRET") ?? "").trim();
  if (!clientId || !clientSecret) return null;
  const mode: CashfreeMode =
    (Deno.env.get("CASHFREE_ENV") ?? "").trim().toLowerCase() === "production"
      ? "production"
      : "sandbox";
  return {
    baseUrl:
      mode === "production" ? "https://api.cashfree.com/pg" : "https://sandbox.cashfree.com/pg",
    mode,
    clientId,
    clientSecret,
  };
}

function configuredOrigin(): string | null {
  for (const name of ["APP_ORIGIN", "APP_ORIGINS"]) {
    const raw = Deno.env.get(name) ?? "";
    for (const value of raw.split(",")) {
      const trimmed = value.trim().replace(/\/+$/, "");
      if (trimmed) return trimmed;
    }
  }
  return null;
}

function allowedOrigin(request: Request): string | null {
  const raw = (request.headers.get("origin") ?? "").trim();
  if (!raw) return null;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  const origin = url.origin;
  const explicit = new Set(
    [
      ...DEFAULT_ORIGINS,
      ...(Deno.env.get("APP_ORIGINS") ?? "").split(",").map((v) => v.trim().replace(/\/+$/, "")),
      ...(Deno.env.get("APP_ORIGIN") ?? "").split(",").map((v) => v.trim().replace(/\/+$/, "")),
    ].filter(Boolean),
  );
  if (explicit.has(origin)) return origin;
  const host = url.hostname.toLowerCase();
  if (url.protocol === "https:" && host.endsWith(".rushikeshjawale2006.workers.dev")) return origin;
  if (url.protocol === "http:" && (host === "localhost" || host === "127.0.0.1")) return origin;
  return null;
}

function corsHeaders(origin: string | null): Record<string, string> {
  const headers: Record<string, string> = {
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
  if (origin) headers["Access-Control-Allow-Origin"] = origin;
  return headers;
}

function json(status: number, body: Record<string, unknown>, origin: string | null): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      ...corsHeaders(origin),
    },
  });
}

function supabaseBase(): string {
  const base = Deno.env.get("SUPABASE_URL");
  if (!base) throw new Error("missing_supabase_url");
  return base.replace(/\/+$/, "");
}

async function requireUser(request: Request, key: string): Promise<AuthedUser | null> {
  const header = request.headers.get("authorization") ?? "";
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  if (!match) return null;
  const apikey =
    Deno.env.get("SUPABASE_PUBLISHABLE_KEY") ?? Deno.env.get("SUPABASE_ANON_KEY") ?? key;
  try {
    const response = await fetch(`${supabaseBase()}/auth/v1/user`, {
      headers: { apikey, authorization: `Bearer ${match[1]}` },
    });
    if (!response.ok) return null;
    const user = (await response.json().catch(() => null)) as AuthedUser | null;
    return user && typeof user.id === "string" ? user : null;
  } catch {
    return null;
  }
}

async function rpc<T>(name: string, args: Record<string, unknown>, key: string): Promise<T> {
  const response = await fetch(`${supabaseBase()}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers: { apikey: key, "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify(args),
  });
  const text = await response.text();
  if (!response.ok) {
    let detail = `rpc_${name}_${response.status}`;
    try {
      const parsed = JSON.parse(text) as { message?: string; error?: string };
      detail = parsed.message || parsed.error || detail;
    } catch {
      if (text) detail = text.slice(0, 300);
    }
    throw new Error(detail);
  }
  return (text ? JSON.parse(text) : null) as T;
}

async function restGet<T>(path: string, key: string): Promise<T> {
  const response = await fetch(`${supabaseBase()}/rest/v1/${path}`, {
    headers: { apikey: key, accept: "application/json" },
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`rest_${response.status}: ${text.slice(0, 200)}`);
  return (text ? JSON.parse(text) : null) as T;
}

async function cashfreeRequest<T>(
  config: CashfreeConfig,
  path: string,
  init: { method?: "GET" | "POST"; body?: Record<string, unknown> } = {},
): Promise<CfResult<T>> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const method = init.method ?? "GET";
    const headers: Record<string, string> = {
      "x-api-version": CASHFREE_API_VERSION,
      "x-client-id": config.clientId,
      "x-client-secret": config.clientSecret,
      accept: "application/json",
      "content-type": "application/json",
    };
    if (method === "POST") headers["x-idempotency-key"] = crypto.randomUUID();
    const response = await fetch(`${config.baseUrl}${path}`, {
      method,
      headers,
      body: init.body ? JSON.stringify(init.body) : undefined,
      signal: controller.signal,
    });
    const text = await response.text();
    let data: unknown = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = null;
    }
    if (!response.ok) {
      const record = (data && typeof data === "object" ? data : {}) as Record<string, unknown>;
      const raw =
        (typeof record.message === "string" && record.message) ||
        (typeof record.error === "string" && record.error) ||
        `Cashfree request failed (${response.status})`;
      return { ok: false, status: response.status, data: null, message: raw.slice(0, 300) };
    }
    return { ok: true, status: response.status, data: data as T };
  } catch (error) {
    const aborted = error instanceof Error && error.name === "AbortError";
    return {
      ok: false,
      status: 0,
      data: null,
      message: aborted ? "Cashfree request timed out." : "Could not reach Cashfree.",
    };
  } finally {
    clearTimeout(timer);
  }
}

function normalizePhone(value: string | null | undefined): string | null {
  const digits = String(value ?? "").replace(/[^0-9]/g, "");
  const local = digits.length === 12 && digits.startsWith("91") ? digits.slice(2) : digits;
  return /^[6-9][0-9]{9}$/.test(local) ? local : null;
}

function eventTimeAfter(lastStatusEventAt: string | null): string {
  const now = Date.now();
  const last = lastStatusEventAt ? Date.parse(lastStatusEventAt) : Number.NaN;
  if (Number.isFinite(last) && now <= last) return new Date(last + 1000).toISOString();
  return new Date(now).toISOString();
}

async function loadSubscription(userId: string, key: string): Promise<SubscriptionRow | null> {
  const rows = await restGet<SubscriptionRow[]>(
    `subscriptions?user_id=eq.${encodeURIComponent(userId)}&select=user_id,plan_id,status,current_period_end,charges_applied,cancel_at_period_end,cashfree_subscription_id,cashfree_cf_subscription_id,cashfree_subscription_status,last_status_event_at,trial_ends_at&limit=1`,
    key,
  );
  return rows?.[0] ?? null;
}

async function entitlementFor(userId: string, key: string): Promise<unknown> {
  return rpc("get_user_entitlement", { p_user_id: userId }, key);
}

async function handleSubscribe(
  user: AuthedUser,
  body: Record<string, unknown>,
  key: string,
  config: CashfreeConfig,
  origin: string | null,
): Promise<Response> {
  const requestedPlan = body.plan_id;
  const planId =
    requestedPlan === "solo_yearly" || requestedPlan === "solo_monthly" ? requestedPlan : null;
  if (!planId) {
    return json(
      400,
      {
        error: "invalid_plan",
        message: "Choose the Monthly or Yearly Solo plan.",
      },
      origin,
    );
  }
  const plans = await restGet<PlanRow[]>(
    `plans?id=eq.${encodeURIComponent(planId)}&select=id,name,price_paise,billing_interval,cashfree_plan_name,active&limit=1`,
    key,
  );
  const plan = plans?.[0];
  if (!plan || !plan.active || plan.billing_interval === "none" || plan.price_paise <= 0) {
    return json(
      503,
      {
        error: "plan_unavailable",
        message: "This plan is not available right now. Please try again later.",
      },
      origin,
    );
  }

  const existing = await loadSubscription(user.id, key);
  if (existing) {
    const periodEnd = existing.current_period_end
      ? Date.parse(existing.current_period_end)
      : Number.NaN;
    const activePaid =
      Number.isFinite(periodEnd) &&
      periodEnd > Date.now() &&
      (Number(existing.charges_applied) >= 1 || existing.status === "active");
    if (activePaid) {
      return json(
        409,
        {
          error: "subscription_active",
          message:
            "You already have an active Solo subscription. Manage it from Settings → Billing.",
        },
        origin,
      );
    }
    // Best-effort: stop an abandoned/pending or failed mandate before creating
    // a new one, so the old mandate cannot charge the customer later.
    if (
      existing.cashfree_subscription_id &&
      !TERMINAL_CASHFREE_STATUSES.has((existing.cashfree_subscription_status ?? "").toUpperCase())
    ) {
      const oldId = existing.cashfree_subscription_id;
      await cashfreeRequest(config, `/subscriptions/${encodeURIComponent(oldId)}/manage`, {
        method: "POST",
        body: { subscription_id: oldId, action: "CANCEL" },
      });
    }
  }

  const profiles = await restGet<
    { owner_name: string | null; business_name: string | null; phone: string | null }[]
  >(
    `profiles?id=eq.${encodeURIComponent(user.id)}&select=owner_name,business_name,phone&limit=1`,
    key,
  ).catch(() => []);
  const profile = profiles?.[0];
  const metadata = user.user_metadata ?? {};
  const customerName =
    (
      profile?.business_name ||
      profile?.owner_name ||
      String(metadata.full_name ?? metadata.name ?? "")
    ).trim() || "BookEase user";
  const email = (user.email ?? "").trim();
  const phone = normalizePhone(user.phone || profile?.phone);
  if (!email) {
    return json(
      422,
      {
        error: "email_required",
        message:
          "Your account needs an email address before subscribing. Add one in your account settings.",
      },
      origin,
    );
  }
  if (!phone) {
    return json(
      422,
      {
        error: "phone_required",
        message: "Add a valid mobile number in Settings → Profile before subscribing to Solo.",
      },
      origin,
    );
  }

  const merchantSubscriptionId = `be_${crypto.randomUUID().replace(/-/g, "")}`;
  const now = new Date();
  // Preserve any remaining free-trial time. Cashfree pushes the debit to the
  // nearest allowed date when the requested first charge is too close.
  const trialEnds = existing?.trial_ends_at ? Date.parse(existing.trial_ends_at) : Number.NaN;
  const firstCharge = new Date(
    Math.max(now.getTime() + 24 * 60 * 60 * 1000, Number.isFinite(trialEnds) ? trialEnds : 0),
  );
  const expiry = new Date(now);
  expiry.setUTCFullYear(expiry.getUTCFullYear() + 10);
  const intervalType = plan.billing_interval === "year" ? "YEAR" : "MONTH";
  const priceRupees = plan.price_paise / 100;
  const returnUrl = `${origin ?? configuredOrigin() ?? DEFAULT_ORIGINS[0]}/billing/return`;

  const created = await cashfreeRequest<CfSubscription>(config, "/subscriptions", {
    method: "POST",
    body: {
      subscription_id: merchantSubscriptionId,
      customer_details: {
        customer_name: customerName.slice(0, 100),
        customer_email: email,
        customer_phone: phone,
      },
      plan_details: {
        plan_name: (plan.cashfree_plan_name || plan.name).slice(0, 40),
        plan_type: "PERIODIC",
        plan_amount: priceRupees,
        plan_max_amount: priceRupees,
        plan_max_cycles: plan.billing_interval === "year" ? 10 : 100,
        plan_intervals: 1,
        plan_interval_type: intervalType,
        plan_currency: "INR",
        plan_note:
          plan.billing_interval === "year"
            ? "BookEase Solo yearly subscription"
            : "BookEase Solo monthly subscription",
      },
      authorization_details: {
        authorization_amount: 1,
        authorization_amount_refund: true,
        payment_methods: ["enach", "pnach", "upi", "card"],
      },
      subscription_meta: {
        return_url: returnUrl,
        notification_channel: ["EMAIL", "SMS"],
      },
      subscription_first_charge_time: firstCharge.toISOString(),
      subscription_expiry_time: expiry.toISOString(),
      subscription_tags: {
        psp_note:
          plan.billing_interval === "year" ? "BookEase Solo Yearly" : "BookEase Solo Monthly",
        user_id: user.id,
        plan_id: planId,
      },
    },
  });

  if (!created.ok || !created.data) {
    console.error("cashfree_create_failed", created.status, created.message ?? "unknown");
    return json(
      502,
      {
        error: "cashfree_error",
        message: created.message ?? "Could not start the Cashfree checkout. Please try again.",
      },
      origin,
    );
  }
  const cf = created.data;
  const sessionId = cf.subscription_session_id;
  if (!sessionId) {
    console.error("cashfree_missing_session", merchantSubscriptionId);
    await cashfreeRequest(
      config,
      `/subscriptions/${encodeURIComponent(merchantSubscriptionId)}/manage`,
      {
        method: "POST",
        body: { subscription_id: merchantSubscriptionId, action: "CANCEL" },
      },
    );
    return json(
      502,
      {
        error: "cashfree_error",
        message: "Cashfree did not return a checkout session. Please try again.",
      },
      origin,
    );
  }

  try {
    await rpc(
      "billing_record_checkout",
      {
        p_user_id: user.id,
        p_plan_id: planId,
        p_cashfree_subscription_id: cf.subscription_id || merchantSubscriptionId,
        p_cf_subscription_id: cf.cf_subscription_id ?? null,
        p_session_id: sessionId,
        p_amount_paise: plan.price_paise,
      },
      key,
    );
  } catch (error) {
    console.error(
      "billing_record_checkout_failed",
      error instanceof Error ? error.message : "unknown",
    );
    await cashfreeRequest(
      config,
      `/subscriptions/${encodeURIComponent(merchantSubscriptionId)}/manage`,
      {
        method: "POST",
        body: { subscription_id: merchantSubscriptionId, action: "CANCEL" },
      },
    );
    const detail = error instanceof Error ? error.message : "";
    if (detail.includes("active subscription already exists")) {
      return json(
        409,
        {
          error: "subscription_active",
          message:
            "You already have an active Solo subscription. Manage it from Settings → Billing.",
        },
        origin,
      );
    }
    return json(
      500,
      {
        error: "checkout_failed",
        message: "Could not start checkout right now. Please try again.",
      },
      origin,
    );
  }

  return json(
    200,
    {
      subscription_id: cf.subscription_id || merchantSubscriptionId,
      plan_id: planId,
      subs_session_id: sessionId,
      cashfree_mode: config.mode,
      amount_paise: plan.price_paise,
    },
    origin,
  );
}

async function handleSync(
  user: AuthedUser,
  key: string,
  config: CashfreeConfig,
  origin: string | null,
): Promise<Response> {
  const existing = await loadSubscription(user.id, key);
  if (!existing?.cashfree_subscription_id) {
    return json(
      200,
      {
        synced: false,
        entitlement: await entitlementFor(user.id, key),
      },
      origin,
    );
  }
  const fetched = await cashfreeRequest<CfSubscription>(
    config,
    `/subscriptions/${encodeURIComponent(existing.cashfree_subscription_id)}`,
  );
  if (!fetched.ok || !fetched.data) {
    return json(
      200,
      {
        synced: false,
        message: fetched.message ?? "Could not refresh subscription status.",
        entitlement: await entitlementFor(user.id, key),
      },
      origin,
    );
  }
  const cf = fetched.data;
  let update: unknown = null;
  if (cf.subscription_status) {
    update = await rpc(
      "billing_update_subscription_status",
      {
        p_cashfree_subscription_id: existing.cashfree_subscription_id,
        p_cf_subscription_id: cf.cf_subscription_id ?? existing.cashfree_cf_subscription_id ?? null,
        p_status: cf.subscription_status,
        p_next_schedule_date: cf.next_schedule_date ?? null,
        p_event_time: eventTimeAfter(existing.last_status_event_at),
        p_from_sync: true,
      },
      key,
    );
  }
  return json(
    200,
    {
      synced: true,
      cashfree_status: cf.subscription_status ?? null,
      update,
      entitlement: await entitlementFor(user.id, key),
    },
    origin,
  );
}

async function handleCancel(
  user: AuthedUser,
  key: string,
  config: CashfreeConfig,
  origin: string | null,
): Promise<Response> {
  const existing = await loadSubscription(user.id, key);
  if (!existing) {
    return json(
      404,
      {
        error: "no_subscription",
        message: "There is no subscription to cancel.",
      },
      origin,
    );
  }
  if (
    existing.status === "cancelled" &&
    existing.cancel_at_period_end &&
    existing.cashfree_subscription_id === null
  ) {
    return json(
      200,
      {
        cancelled: true,
        already_cancelled: true,
        entitlement: await entitlementFor(user.id, key),
      },
      origin,
    );
  }
  if (
    existing.cancel_at_period_end &&
    ["cancelled", "expired", "completed"].includes(existing.status)
  ) {
    return json(
      200,
      {
        cancelled: true,
        already_cancelled: true,
        entitlement: await entitlementFor(user.id, key),
      },
      origin,
    );
  }
  if (!existing.cashfree_subscription_id) {
    return json(
      409,
      {
        error: "no_paid_subscription",
        message:
          "There is no paid subscription to cancel. Your account will move to the Free plan when the trial ends.",
      },
      origin,
    );
  }

  const subscriptionId = existing.cashfree_subscription_id;
  const managed = await cashfreeRequest<Record<string, unknown>>(
    config,
    `/subscriptions/${encodeURIComponent(subscriptionId)}/manage`,
    { method: "POST", body: { subscription_id: subscriptionId, action: "CANCEL" } },
  );
  if (!managed.ok) {
    // A rejected cancel is acceptable when Cashfree already considers the
    // subscription terminal (for example, link expired or already cancelled).
    const fetched = await cashfreeRequest<CfSubscription>(
      config,
      `/subscriptions/${encodeURIComponent(subscriptionId)}`,
    );
    const status = (fetched.data?.subscription_status ?? "").toUpperCase();
    const terminal = TERMINAL_CASHFREE_STATUSES.has(status);
    if (!fetched.ok || !terminal) {
      console.error("cashfree_cancel_failed", managed.status, managed.message ?? "unknown");
      return json(
        502,
        {
          error: "cancel_failed",
          message:
            managed.message ?? "Could not cancel the subscription with Cashfree. Please try again.",
        },
        origin,
      );
    }
  }

  const update = await rpc(
    "billing_update_subscription_status",
    {
      p_cashfree_subscription_id: subscriptionId,
      p_cf_subscription_id: existing.cashfree_cf_subscription_id ?? null,
      p_status: "CANCELLED",
      p_next_schedule_date: null,
      p_event_time: eventTimeAfter(existing.last_status_event_at),
    },
    key,
  );
  return json(
    200,
    {
      cancelled: true,
      update,
      entitlement: await entitlementFor(user.id, key),
    },
    origin,
  );
}

Deno.serve(async (request: Request) => {
  const requestOrigin = (request.headers.get("origin") ?? "").trim();
  const origin = allowedOrigin(request);
  if (requestOrigin && !origin) {
    return json(403, { error: "origin_not_allowed", message: "This origin is not allowed." }, null);
  }
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders(origin) });
  }
  if (request.method === "GET") {
    const config = cashfreeConfig();
    return json(
      200,
      {
        paid_checkout_available:
          config?.mode === "production" && Deno.env.get("CASHFREE_LIVE_ENABLED") === "true",
      },
      origin,
    );
  }
  if (request.method !== "POST") {
    return json(405, { error: "method_not_allowed", message: "Use POST." }, origin);
  }

  let key = "";
  try {
    key = serviceKey();
  } catch {
    return json(
      503,
      { error: "not_configured", message: "Billing is not configured yet." },
      origin,
    );
  }
  if (!key) {
    return json(
      503,
      { error: "not_configured", message: "Billing is not configured yet." },
      origin,
    );
  }

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return json(400, { error: "invalid_request", message: "Invalid billing request." }, origin);
  }

  const user = await requireUser(request, key);
  if (!user) {
    return json(
      401,
      { error: "unauthorized", message: "Sign in again to manage billing." },
      origin,
    );
  }

  const action = typeof body.action === "string" ? body.action : "";
  if (action !== "sync" && action !== "cancel" && action !== "subscribe") {
    return json(
      400,
      {
        error: "invalid_action",
        message: "Choose a valid billing action.",
      },
      origin,
    );
  }

  const config = cashfreeConfig();
  if (!config) {
    return json(
      503,
      {
        error: "not_configured",
        message: "Billing is not configured yet. Please try again later.",
      },
      origin,
    );
  }

  // This project serves the public BookEase app. Do not create test mandates
  // for real visitors while the Cashfree production account is being set up.
  if (
    action === "subscribe" &&
    (config.mode !== "production" || Deno.env.get("CASHFREE_LIVE_ENABLED") !== "true")
  ) {
    return json(
      503,
      {
        error: "live_billing_unavailable",
        message: "Paid plans are temporarily unavailable while live billing is being set up.",
      },
      origin,
    );
  }

  try {
    if (action === "subscribe") return await handleSubscribe(user, body, key, config, origin);
    if (action === "sync") return await handleSync(user, key, config, origin);
    return await handleCancel(user, key, config, origin);
  } catch (error) {
    console.error(
      "billing_request_failed",
      action,
      error instanceof Error ? error.message : "unknown",
    );
    return json(
      500,
      {
        error: "billing_failed",
        message: "Billing is temporarily unavailable. Please try again.",
      },
      origin,
    );
  }
});
