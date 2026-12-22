import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useProfile } from "@/hooks/use-profile";
import type { Entitlement } from "@/lib/billing";

export function useEntitlements() {
  const { data: account } = useProfile();
  const userId = account?.user?.id;
  return useQuery({
    queryKey: ["entitlement", userId],
    enabled: !!userId,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_my_entitlements", {});
      if (error) throw error;
      return data as unknown as Entitlement;
    },
    staleTime: 30_000,
    refetchOnWindowFocus: true,
  });
}
