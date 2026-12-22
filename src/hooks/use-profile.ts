import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export const profileKey = ["profile"] as const;

export function useProfile() {
  return useQuery({
    queryKey: profileKey,
    queryFn: async () => {
      const { data: userRes } = await supabase.auth.getUser();
      const user = userRes.user;
      if (!user) return null;
      const { data, error } = await supabase
        .from("profiles")
        .select("*")
        .eq("id", user.id)
        .maybeSingle();
      if (error) throw error;
      if (!data) {
        // Recover an account whose profile was removed, without overwriting an existing profile.
        const { error: createError } = await supabase.from("profiles").upsert({
          id: user.id,
          owner_name: user.user_metadata["full_name"] ?? user.user_metadata["name"] ?? null,
        }, { onConflict: "id", ignoreDuplicates: true });
        if (createError) throw createError;
        const { data: restored, error: readError } = await supabase.from("profiles").select("*").eq("id", user.id).single();
        if (readError) throw readError;
        return { user, profile: restored };
      }
      return { user, profile: data };
    },
  });
}
