import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { orderByIds } from "./useRecommendations";

type Publication = Tables<"publications">;
type Cat = "livre" | "memoire" | "tfc" | "article";

/** Ancien calcul (même auteur, puis même catégorie) : secours si la fonction en base échoue. */
async function legacySimilar(id: string, category: string, author: string | undefined, limit: number) {
  const out: Publication[] = [];
  const seen = new Set<string>([id]);

  if (author) {
    const { data } = await supabase
      .from("publications")
      .select("*")
      .eq("is_published", true)
      .eq("author", author)
      .neq("id", id)
      .order("created_at", { ascending: false })
      .limit(limit);
    for (const p of data || []) {
      if (!seen.has(p.id)) {
        out.push(p);
        seen.add(p.id);
      }
    }
  }

  if (out.length < limit) {
    const { data } = await supabase
      .from("publications")
      .select("*")
      .eq("is_published", true)
      .eq("category", category as Cat)
      .neq("id", id)
      .order("views_count", { ascending: false })
      .limit(limit);
    for (const p of data || []) {
      if (out.length >= limit) break;
      if (!seen.has(p.id)) {
        out.push(p);
        seen.add(p.id);
      }
    }
  }

  return out.slice(0, limit);
}

/**
 * « Vous aimerez aussi » : ouvrages proches (auteur, discipline Dewey, mots-clés, catégorie)
 * et ouvrages lus par les lecteurs de celui-ci — calculé en base par similar_publications.
 */
export function useSimilarPublications(
  id: string | undefined,
  category: string | undefined,
  author: string | undefined,
  limit = 6,
) {
  return useQuery({
    queryKey: ["similar-publications", id, limit],
    enabled: !!id && !!category,
    staleTime: 5 * 60 * 1000,
    queryFn: async () => {
      const { data: ranked, error } = await supabase.rpc("similar_publications", {
        p_id: id!,
        p_limit: limit,
      });
      if (error || !ranked) return legacySimilar(id!, category!, author, limit);
      if (ranked.length === 0) return [];

      const ids = ranked.map((r) => r.publication_id);
      const { data: pubs, error: pubErr } = await supabase
        .from("publications")
        .select("*")
        .in("id", ids)
        .eq("is_published", true);
      if (pubErr) throw pubErr;
      return orderByIds(ids, pubs || []);
    },
  });
}
