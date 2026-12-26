import { supabase } from "@/integrations/supabase/client";

export type AdminOverview = {
  generated_at: string;
  artists: Array<{
    id: string;
    business_name: string | null;
    owner_name: string | null;
    city: string | null;
    email: string | null;
    phone: string | null;
    slug: string | null;
    created_at: string;
    effective_plan?: string;
  }>;
  subscriptions: Array<{
    user_id: string;
    plan_id: string | null;
    status: string;
    current_period_end: string | null;
    cashfree_subscription_status: string | null;
    last_payment_at: string | null;
    last_payment_error: string | null;
  }>;
  bookings: Array<{
    id: string;
    user_id: string;
    booking_date: string;
    status: string;
    created_at: string;
  }>;
  messages: Array<{
    id: string;
    user_id: string;
    booking_id: string | null;
    recipient_role: string;
    event_type: string;
    status: string;
    error_code: string | null;
    updated_at: string;
  }>;
  orders: Array<{
    id: string;
    user_id: string;
    status: string;
    amount_paise: number;
    created_at: string;
  }>;
  grants: Array<{ user_id: string; expires_at: string; reason: string; revoked_at: string | null }>;
  notes: Array<{ id: string; artist_id: string; body: string; created_at: string }>;
  activity: Array<{
    id: string;
    artist_id: string;
    action: string;
    details: Record<string, unknown>;
    created_at: string;
  }>;
};

export async function getAdminOverview(): Promise<AdminOverview> {
  const { data, error } = await supabase.functions.invoke("admin-dashboard", { method: "GET" });
  if (error) throw error;
  return data as AdminOverview;
}

export async function hasAdminAccess(): Promise<boolean> {
  const { data, error } = await supabase.functions.invoke("admin-dashboard?mode=access", {
    method: "GET",
  });
  return !error && data?.admin === true;
}

export type AdminAction =
  "grant_solo" | "revoke_solo" | "business_name" | "owner_name" | "city" | "add_note";

export async function manageArtist(input: {
  artist_id: string;
  action: AdminAction;
  payload: Record<string, unknown>;
}): Promise<void> {
  const { data, error } = await supabase.functions.invoke("admin-dashboard", {
    method: "POST",
    body: input,
  });
  if (error) {
    const detail = await (error as { context?: Response }).context?.json?.().catch(() => null);
    throw new Error(detail?.error ?? error.message);
  }
  if (!data?.ok) throw new Error("Action was not completed");
}
