import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "./useAuth";

/** Pourquoi un ouvrage est proposé (calculé en base par recommend_for_you). */
export type RecommendationReason =
  | "gouts"
  | "lecteurs"
  | "tendance"
  | "nouveaute"
  | "populaire"
  | "reprendre";

export interface Recommendation {
  id: string;
  title: string;
  author: string;
  category: string;
  cover_image_url: string | null;
  views_count: number;
  reason: RecommendationReason | null;
}

const COLUMNS = "id, title, author, category, cover_image_url, views_count";

type PubRow = Omit<Recommendation, "reason">;

/** Remet les ouvrages dans l'ordre du classement (la requête .in() ne le garde pas). */
export function orderByIds<T extends { id: string }>(ids: string[], rows: T[]): T[] {
  const byId = new Map(rows.map((r) => [r.id, r]));
  return ids.map((id) => byId.get(id)).filter((r): r is T => !!r);
}

async function popularFallback(limit: number): Promise<Recommendation[]> {
  const { data, error } = await supabase
    .from("publications")
    .select(COLUMNS)
    .eq("is_published", true)
    .order("views_count", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data || []).map((p) => ({ ...(p as PubRow), reason: "populaire" as const }));
}

/**
 * « Pour vous » : classement personnalisé calculé en base (goûts du lecteur, lecteurs qui lui
 * ressemblent, tendance, nouveautés, variété). Visiteur : tendance et nouveautés.
 */
export function useRecommendations(limit = 10) {
  const { user } = useAuth();

  return useQuery<Recommendation[]>(recommendationsQuery(user?.id, limit));
}

/** Aussi utilisée pour préparer la rangée « Pour vous » avant l'ouverture de la bibliothèque. */
export const recommendationsQuery = (userId: string | undefined, limit: number) => ({
  queryKey: ["recommendations", userId ?? "visiteur", limit],
  staleTime: 5 * 60 * 1000,
  queryFn: async (): Promise<Recommendation[]> => {
    const { data: ranked, error } = await supabase.rpc("recommend_for_you", { p_limit: limit });
    if (error || !ranked) return popularFallback(limit);
    if (ranked.length === 0) return [];

    const ids = ranked.map((r) => r.publication_id);
    const reasons = new Map(ranked.map((r) => [r.publication_id, r.reason as RecommendationReason]));
    const { data: pubs, error: pubErr } = await supabase
      .from("publications")
      .select(COLUMNS)
      .in("id", ids)
      .eq("is_published", true);
    if (pubErr) throw pubErr;

    return orderByIds(ids, (pubs || []) as PubRow[]).map((p) => ({
      ...p,
      reason: reasons.get(p.id) ?? null,
    }));
  },
});
