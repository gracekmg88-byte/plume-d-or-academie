import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { ReviewCheck, ReviewLevel } from "@/hooks/useSubmissionReview";

/** Rapport du robot sur un dépôt d'étudiant (visible par l'administration seulement). */
export interface StudentReview {
  id: string;
  submission_id: string;
  verdict: ReviewLevel;
  real_page_count: number | null;
  checks: ReviewCheck[];
  ai: { overview?: string; last_page_content?: string } | null;
  similar_works: { title: string; share: number }[];
  created_at: string;
}

const KEY = ["student-reviews"];

/** Dernier rapport de chaque dépôt, rangé par identifiant de dépôt. */
export function useStudentReviews(enabled: boolean) {
  return useQuery({
    queryKey: KEY,
    enabled,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("student_submission_reviews")
        .select("id, submission_id, verdict, real_page_count, checks, ai, similar_works, created_at")
        .order("created_at", { ascending: false });
      if (error) throw error;
      const latest: Record<string, StudentReview> = {};
      for (const r of (data ?? []) as unknown as StudentReview[]) latest[r.submission_id] ??= r;
      return latest;
    },
  });
}

export function useRunStudentReview() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (submissionId: string) => {
      const { data, error } = await supabase.functions.invoke("review-student-submission", { body: { submission_id: submissionId } });
      if (error) {
        const ctx = (error as { context?: Response }).context;
        const body = ctx && typeof ctx.json === "function" ? await ctx.json().catch(() => null) : null;
        throw new Error(body?.error || "La vérification n'a pas pu être faite. Réessayez dans quelques minutes.");
      }
      return data as StudentReview;
    },
    onSuccess: (review) => {
      qc.setQueryData<Record<string, StudentReview>>(KEY, (old) => ({ ...old, [review.submission_id]: review }));
    },
  });
}
