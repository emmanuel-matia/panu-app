import { useQuery } from "@tanstack/react-query";

import { useAuth } from "@/hooks/useAuth";
import { supabase } from "@/integrations/supabase/client";

/** What the server says about this account: test payments allowed (founder and named testers) and the offer in force. Display only; the server re-checks every action. */
export function usePaymentAccess(): { test: boolean; plan: "free" | "premium" | "pro"; plansLive: boolean } {
  const { user } = useAuth();
  const q = useQuery({
    queryKey: ["payment-access", user?.id],
    enabled: Boolean(user),
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("my_payment_access");
      if (error) throw error;
      const value = (data ?? {}) as { test?: unknown; plan?: unknown; premium?: unknown; pro?: unknown };
      const plan: "free" | "premium" | "pro" = value.plan === "pro" ? "pro" : value.plan === "premium" ? "premium" : "free";
      return { test: value.test === true, plan, plansLive: value.premium === "live" || value.pro === "live" };
    },
  });
  return q.data ?? { test: false, plan: "free", plansLive: false };
}
