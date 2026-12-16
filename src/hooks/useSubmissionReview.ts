import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export type ReviewLevel = "ok" | "warning" | "blocking";

export interface ReviewCheck {
  id: string;
  level: ReviewLevel;
  label: string;
  detail?: string;
}

export interface SubmissionReview {
  id: string;
  submission_id: string;
  version: number;
  pdf_path: string | null;
  trigger: "author" | "submit" | "admin";
  verdict: ReviewLevel;
  score: number;
  real_page_count: number | null;
  checks: ReviewCheck[];
  ai: {
    content_overview?: string;
    document_kind?: string;
    structure?: Record<string, boolean>;
    quality_notes?: string[];
  } | null;
  suggestions: { dewey: string | null; keywords: string[]; summary: string | null } | null;
  similar_works: { type: "publication" | "submission"; id: string | null; title: string; share: number }[];
  created_at: string;
}

/** Dernier rapport du robot pour un ouvrage (null s'il n'a jamais été vérifié). */
export function useLatestSubmissionReview(submissionId: string | undefined) {
  return useQuery({
    queryKey: ["submission-review", submissionId],
    enabled: !!submissionId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("submission_reviews")
        .select("*")
        .eq("submission_id", submissionId!)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      return (data as unknown as SubmissionReview) ?? null;
    },
  });
}

/** Lance le robot (« author » : l'auteur, « submit » : après l'envoi, « admin » : l'administration). */
export function useRunSubmissionReview() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ submissionId, trigger }: { submissionId: string; trigger: "author" | "submit" | "admin" }) => {
      const { data, error } = await supabase.functions.invoke("review-submission", {
        body: { submission_id: submissionId, trigger },
      });
      if (error) {
        const ctx = (error as { context?: Response }).context;
        const body = ctx && typeof ctx.json === "function" ? await ctx.json().catch(() => null) : null;
        throw new Error(body?.error || "La vérification n'a pas pu être faite. Réessayez dans quelques minutes.");
      }
      if (data?.error) throw new Error(data.error);
      return data as SubmissionReview;
    },
    onSuccess: (review) => {
      qc.setQueryData(["submission-review", review.submission_id], review);
    },
  });
}
