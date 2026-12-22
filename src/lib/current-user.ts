import { supabase } from "@/integrations/supabase/client";

export async function currentUserId() {
  const { data, error } = await supabase.auth.getUser();
  if (error) throw error;
  if (!data.user) throw new Error("Your session has expired. Sign in again.");
  return data.user.id;
}
