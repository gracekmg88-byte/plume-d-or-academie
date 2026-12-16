import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { ReviewCheck, ReviewLevel } from "@/hooks/useSubmissionReview";

export interface AuthorProfileReview {
  id: string;
  author_profile_id: string;
  trigger: "signup" | "update" | "author" | "admin";
  verdict: ReviewLevel;
  score: number;
  checks: ReviewCheck[];
  ai: { overview?: string; coherent?: boolean } | null;
  auto_approved: boolean;
  created_at: string;
}

/**
 * Dernier rapport du robot pour un profil auteur.
 * `waitAfter` : date de la dernière modification du profil ; tant qu'aucun rapport plus récent n'existe,
 * la requête se relance (le robot est appelé par la base, en arrière-plan), pendant 2 minutes au plus.
 */
export function useLatestAuthorProfileReview(profileId: string | undefined, waitAfter?: string | null) {
  return useQuery({
    queryKey: ["author-profile-review", profileId],
    enabled: !!profileId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("author_profile_reviews")
        .select("*")
        .eq("author_profile_id", profileId!)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      return (data as unknown as AuthorProfileReview) ?? null;
    },
    refetchInterval: (query) => {
      if (!waitAfter) return false;
      const since = Date.now() - new Date(waitAfter).getTime();
      if (since > 120_000) return false;
      const r = query.state.data as AuthorProfileReview | null | undefined;
      return !r || new Date(r.created_at).getTime() < new Date(waitAfter).getTime() - 2000 ? 4000 : false;
    },
  });
}

/** Relance le robot sur un profil (« admin » côté administration, « author » côté auteur). */
export function useRunAuthorProfileReview() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (profileId: string) => {
      const { data, error } = await supabase.functions.invoke("review-author-profile", {
        body: { profile_id: profileId },
      });
      if (error) {
        const ctx = (error as { context?: Response }).context;
        const body = ctx && typeof ctx.json === "function" ? await ctx.json().catch(() => null) : null;
        throw new Error(body?.error || "La vérification n'a pas pu être faite. Réessayez dans quelques minutes.");
      }
      if (data?.error) throw new Error(data.error);
      return data as AuthorProfileReview;
    },
    onSuccess: (review) => {
      qc.setQueryData(["author-profile-review", review.author_profile_id], review);
      qc.invalidateQueries({ queryKey: ["admin-author-overview"] });
      qc.invalidateQueries({ queryKey: ["my-author-profile"] });
    },
  });
}
