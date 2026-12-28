import { useQuery } from "@tanstack/react-query";
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
export function usePlanPrices() {
  return useQuery({
    queryKey: ["public-prices"],
    queryFn: async () => {
      const { data, error } = await (supabase as SupabaseClient)
        .from("plans")
        .select("id,price_paise")
        .in("id", ["solo_monthly", "solo_yearly"]);
      if (error || data?.length !== 2) throw new Error("Cannot verify prices");
      return Object.fromEntries(
        data.map((p) => [p.id, "₹" + (p.price_paise / 100).toLocaleString("en-IN")]),
      ) as Record<string, string>;
    },
    staleTime: 30000,
  });
}
