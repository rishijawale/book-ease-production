import { supabase } from "@/integrations/supabase/client";

export type AdminOverview = {
  generated_at: string;
  artists: Array<{
    id: string;
    business_name: string | null;
    owner_name: string | null;
    slug: string | null;
    created_at: string;
    effective_plan?: string;
  }>;
  subscriptions: Array<{
    user_id: string;
    plan_id: string | null;
    status: string;
    current_period_end: string | null;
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
