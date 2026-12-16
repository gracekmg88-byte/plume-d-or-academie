import { Sparkles } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useLanguage } from "@/contexts/LanguageContext";

/** Réglage « Recommandations personnalisées » (user_profiles.personalized_recommendations). */
export function PersonalizationCard() {
  const { user } = useAuth();
  const { t } = useLanguage();
  const queryClient = useQueryClient();

  const { data: enabled, isLoading } = useQuery({
    queryKey: ["personalized-recommendations", user?.id],
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("user_profiles")
        .select("personalized_recommendations")
        .eq("user_id", user!.id)
        .maybeSingle();
      if (error) throw error;
      return data?.personalized_recommendations ?? true;
    },
  });

  const toggle = useMutation({
    mutationFn: async (value: boolean) => {
      const { error } = await supabase
        .from("user_profiles")
        .update({ personalized_recommendations: value })
        .eq("user_id", user!.id);
      if (error) throw error;
      return value;
    },
    onSuccess: (value) => {
      queryClient.setQueryData(["personalized-recommendations", user?.id], value);
      queryClient.invalidateQueries({ queryKey: ["recommendations"] });
      toast.success(value ? t("reco.settingOn") : t("reco.settingOff"));
    },
    onError: () => toast.error(t("reco.settingError")),
  });

  if (!user) return null;

  return (
    <div className="border-t border-border pt-6">
      <h3 className="font-semibold text-foreground mb-1 flex items-center gap-2">
        <Sparkles className="h-4 w-4" />
        {t("reco.settingTitle")}
      </h3>
      <p className="text-xs text-muted-foreground mb-4">{t("reco.settingHelp")}</p>
      <div className="flex items-center justify-between bg-muted/50 rounded-lg px-4 py-3">
        <Label htmlFor="reco-personalized" className="text-sm font-medium cursor-pointer">
          {t("reco.title")}
        </Label>
        <Switch
          id="reco-personalized"
          checked={enabled ?? true}
          onCheckedChange={(checked) => toggle.mutate(checked)}
          disabled={isLoading || toggle.isPending}
        />
      </div>
    </div>
  );
}
