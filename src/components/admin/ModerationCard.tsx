import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Flag } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

/** Carte du tableau de bord : modération du chat et des commentaires (signalements à traiter). */
export function ModerationCard() {
  const { data: open = 0 } = useQuery({
    queryKey: ["admin-open-reports"],
    queryFn: async () => {
      const { count } = await supabase.from("content_reports").select("id", { count: "exact", head: true }).eq("status", "open");
      return count ?? 0;
    },
  });
  return (
    <Link to="/admin/moderation" className="block">
      <div className="bg-card rounded-xl border border-border p-6 hover:shadow-elegant transition-all">
        <div className="flex items-center gap-4">
          <div className="relative h-12 w-12 rounded-lg bg-rose-500/10 flex items-center justify-center">
            <Flag className="h-6 w-6 text-rose-600" />
            {open > 0 && (
              <span className="absolute -top-1.5 -right-1.5 min-w-5 h-5 px-1 rounded-full bg-destructive text-destructive-foreground text-[11px] font-bold flex items-center justify-center">
                {open}
              </span>
            )}
          </div>
          <div>
            <div className="font-semibold text-foreground">Chat et commentaires</div>
            <div className="text-sm text-muted-foreground">
              {open > 0 ? `${open} signalement${open > 1 ? "s" : ""} à traiter` : "Modération, signalements"}
            </div>
          </div>
        </div>
      </div>
    </Link>
  );
}
