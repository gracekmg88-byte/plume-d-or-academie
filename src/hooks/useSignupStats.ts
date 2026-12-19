import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { InviteEvent, InviteSource } from "@/lib/signup-invite";

export interface SignupStats {
  total: number;
  daily: { day: string; count: number }[];
  invites: { source: InviteSource; event: InviteEvent; count: number }[];
}

export function useSignupStats(days = 30) {
  return useQuery({
    queryKey: ["admin-signup-stats", days],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("admin_signup_stats", { _days: days });
      if (error) throw error;
      return data as unknown as SignupStats;
    },
  });
}
