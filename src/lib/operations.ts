import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
export type Ticket = {
  id: string;
  user_id: string;
  body: string;
  reply: string;
  status: string;
  created_at: string;
};
export type Config = { notice: string; maintenance: boolean; support: boolean; promos: boolean };
export type Studio = Config & { paused: boolean; admin: boolean; tickets: Ticket[] | null };
type Row = { id: string; user_id: string };
export type Operations = {
  config: Config;
  charges: { user_id: string; created_at: string; paise: number }[] | null;
  flags: { id: string; test: boolean; paused: boolean }[] | null;
  cases: Ticket[] | null;
  codes:
    | { code: string; days: number; cap: number; used: number; expires: string; enabled: boolean }[]
    | null;
  clients: (Row & { name: string; phone: string; email: string })[] | null;
  appointments:
    | (Row & {
        client_name: string;
        client_id: string;
        client_phone: string;
        service_name: string;
        booking_date: string;
        booking_time: string;
        updated_at: string;
        status: string;
        amount: number;
        advance_paid: number;
      })[]
    | null;
  people: {
    id: string;
    last_sign_in_at: string;
    trial_ends_at: string;
    next_charge_at: string;
    reminders: boolean;
  }[];
  jobs:
    | (Row & {
        booking_id: string;
        status: string;
        event_type: string;
        recipient_role: string;
        updated_at: string;
        error_code: string;
        due_at: string;
      })[]
    | null;
  plans: {
    id: string;
    name: string;
    price_paise: number;
    active: boolean;
    features: Record<string, unknown>;
  }[];
};
export async function operation<T = Operations>(op = "read", args: Record<string, unknown> = {}) {
  const { data, error } = await (supabase as SupabaseClient).rpc("operator_console", { op, args });
  if (error) throw new Error(error.message);
  return data as T;
}
export async function studio(op = "read", val = "") {
  const { data, error } = await (supabase as SupabaseClient).rpc("studio_tools", { op, val });
  if (error) throw new Error(error.message);
  return data as Studio;
}
