import { supabase } from "@/integrations/supabase/client";

export type PlanId = "solo_monthly" | "solo_yearly";
export type FreePlanId = "free";
export type BillingAction = "subscribe" | "sync" | "cancel";

export type EntitlementFeatures = {
  solo_access?: boolean;
  booking_limit?: number | null;
  public_booking_page?: boolean;
  advance_tracking?: boolean;
  whatsapp_reminders?: boolean;
  csv_export?: boolean;
};

export type Entitlement = {
  plan: "free" | "trial" | "solo";
  tier: string;
  has_solo_access: boolean;
  is_trial: boolean;
  trial_started_at: string | null;
  trial_ends_at: string | null;
  plan_id: string | null;
  paid_plan_id: PlanId | null;
  plan_name: string | null;
  status: string | null;
  cashfree_subscription_status: string | null;
  current_period_start: string | null;
  current_period_end: string | null;
  cancel_at_period_end: boolean;
  next_charge_at: string | null;
  last_payment_at: string | null;
  last_payment_failure_at: string | null;
  last_payment_error: string | null;
  charges_applied: number;
  activated_at: string | null;
  cancelled_at: string | null;
  has_billing_subscription: boolean;
  is_trial_used: boolean;
  bookings_used_this_month: number;
  booking_limit: number | null;
  bookings_remaining: number | null;
  month_start: string | null;
  features: EntitlementFeatures;
};

export type CheckoutResponse = {
  subscription_id: string;
  plan_id: PlanId;
  subs_session_id: string;
  cashfree_mode: "sandbox" | "production";
  amount_paise: number;
};

export type SyncResponse = {
  synced: boolean;
  cashfree_status?: string | null;
  update?: unknown;
  entitlement?: Entitlement;
  message?: string;
};

export type CancelResponse = {
  cancelled: boolean;
  already_cancelled?: boolean;
  update?: unknown;
  entitlement?: Entitlement;
};

export const PLAN_NAMES: Record<string, string> = {
  solo_monthly: "Solo Monthly",
  solo_yearly: "Solo Yearly",
  trial: "2-day free trial",
  free: "Free",
};

export const PLAN_PRICES = {
  solo_monthly: { paise: 39900, label: "₹399", cadence: "30 days" },
  solo_yearly: { paise: 399900, label: "₹3,999", cadence: "year" },
} as const;

export class BillingError extends Error {
  code?: string;
  status?: number;
  constructor(message: string, code?: string, status?: number) {
    super(message);
    this.name = "BillingError";
    this.code = code;
    this.status = status;
  }
}

export function billingErrorMessage(error: unknown) {
  if (error instanceof Error && error.message) return error.message;
  return "Billing is temporarily unavailable. Please try again.";
}

function supabaseUrl() {
  return (import.meta.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || "").replace(/\/+$/, "");
}

function supabaseKey() {
  return (
    import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_PUBLISHABLE_KEY || ""
  );
}

export async function paidCheckoutAvailable(): Promise<boolean> {
  const base = supabaseUrl();
  if (!base) return false;
  try {
    const response = await fetch(`${base}/functions/v1/billing`);
    if (!response.ok) return false;
    const body = (await response.json()) as { paid_checkout_available?: boolean };
    return body.paid_checkout_available === true;
  } catch {
    return false;
  }
}

export async function billingRequest<T>(
  action: BillingAction,
  payload: Record<string, unknown> = {},
): Promise<T> {
  const base = supabaseUrl();
  if (!base) {
    throw new BillingError(
      "Billing is not configured yet. Please try again later.",
      "not_configured",
    );
  }
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  const token = sessionData.session?.access_token;
  if (sessionError || !token) {
    throw new BillingError("Sign in again to manage billing.", "unauthorized", 401);
  }
  let response: Response;
  try {
    response = await fetch(`${base}/functions/v1/billing`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        apikey: supabaseKey(),
        authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ action, ...payload }),
    });
  } catch {
    throw new BillingError(
      "Could not reach the billing service. Check your connection and try again.",
      "network_error",
    );
  }
  const text = await response.text();
  let body: unknown = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = null;
  }
  const record = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;
  if (!response.ok) {
    const message =
      (typeof record.message === "string" && record.message) ||
      (typeof record.error === "string" && record.error) ||
      `Billing request failed (${response.status}).`;
    const code = typeof record.error === "string" ? record.error : undefined;
    throw new BillingError(message, code, response.status);
  }
  return body as T;
}

type CashfreeCheckoutResult = { error?: { message?: string } } | null | undefined;
type CashfreeInstance = {
  subscriptionsCheckout: (options: {
    subsSessionId: string;
    redirectTarget: "_self" | "_blank";
  }) => Promise<CashfreeCheckoutResult>;
};
type CashfreeFactory = (options: { mode: "sandbox" | "production" }) => CashfreeInstance;

let sdkPromise: Promise<CashfreeFactory> | null = null;

function loadCashfreeSdk(): Promise<CashfreeFactory> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("Checkout can only open in the browser."));
  }
  const holder = window as unknown as { Cashfree?: CashfreeFactory };
  if (holder.Cashfree) return Promise.resolve(holder.Cashfree);
  if (!sdkPromise) {
    sdkPromise = new Promise<CashfreeFactory>((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://sdk.cashfree.com/js/v3/cashfree.js";
      script.async = true;
      script.onload = () => {
        if (holder.Cashfree) resolve(holder.Cashfree);
        else {
          sdkPromise = null;
          reject(new Error("Could not load Cashfree checkout. Please try again."));
        }
      };
      script.onerror = () => {
        sdkPromise = null;
        reject(new Error("Could not load Cashfree checkout. Check your connection and try again."));
      };
      document.head.appendChild(script);
    });
  }
  return sdkPromise;
}

export async function openCashfreeCheckout(
  sessionId: string,
  mode: "sandbox" | "production",
): Promise<void> {
  const factory = await loadCashfreeSdk();
  const cashfree = factory({ mode });
  const result = await cashfree.subscriptionsCheckout({
    subsSessionId: sessionId,
    redirectTarget: "_self",
  });
  if (result?.error) {
    throw new Error(result.error.message || "Could not open Cashfree checkout. Please try again.");
  }
}

export function formatIstDateTime(value: string | null | undefined) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
}

export function formatIstDate(value: string | null | undefined) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export function trialRemainingLabel(trialEndsAt: string | null | undefined) {
  if (!trialEndsAt) return "";
  const ms = Date.parse(trialEndsAt) - Date.now();
  if (!Number.isFinite(ms) || ms <= 0) return "Trial ended";
  const hours = Math.ceil(ms / 3_600_000);
  if (hours <= 1) return "Less than an hour left";
  if (hours < 24) return `${hours} hour${hours === 1 ? "" : "s"} left`;
  const days = Math.ceil(hours / 24);
  return `${days} day${days === 1 ? "" : "s"} left`;
}

export function planLabel(planId: string | null | undefined) {
  if (!planId) return "";
  return PLAN_NAMES[planId] ?? planId;
}
