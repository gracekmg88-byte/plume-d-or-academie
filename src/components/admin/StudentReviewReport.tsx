import { Loader2, RefreshCw, ScanSearch } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { ReviewChecksList } from "@/components/author/SubmissionReviewReport";
import type { StudentReview } from "@/hooks/useStudentReview";
import type { ReviewLevel } from "@/hooks/useSubmissionReview";

const VERDICT: Record<ReviewLevel, { short: string; title: string; text: string; box: string; badge: string }> = {
  ok: {
    short: "Conforme", title: "Conforme", text: "Le robot n'a trouvé aucun problème. La décision vous revient.",
    box: "border-emerald-500/40 bg-emerald-500/5", badge: "text-emerald-700 dark:text-emerald-400",
  },
  warning: {
    short: "À regarder", title: "Points à regarder", text: "Lisez les points ci-dessous et ouvrez le PDF si besoin, avant de décider.",
    box: "border-amber-500/40 bg-amber-500/5", badge: "text-amber-700 dark:text-amber-400",
  },
  blocking: {
    short: "Problème sérieux", title: "Problème sérieux", text: "Ce document ne devrait pas être publié en l'état. Contrôlez les points en rouge.",
    box: "border-destructive/40 bg-destructive/5", badge: "text-destructive",
  },
};

export function StudentReviewBadge({ verdict, className }: { verdict: ReviewLevel; className?: string }) {
  return <p className={cn("text-xs font-medium whitespace-nowrap", VERDICT[verdict].badge, className)}>{VERDICT[verdict].short}</p>;
}

interface Props {
  review: StudentReview | undefined;
  running: boolean;
  onRun: () => void;
}

export function StudentReviewReport({ review, running, onRun }: Props) {
  if (running) {
    return (
      <div className="flex flex-col items-center gap-3 py-10 text-center" role="status">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
        <p className="text-sm text-muted-foreground">Le robot lit le document. Cela prend environ une minute, parfois deux.</p>
      </div>
    );
  }
  if (!review) {
    return (
      <Button variant="outline" onClick={onRun} className="gap-2"><ScanSearch className="h-4 w-4" /> Vérifier le document</Button>
    );
  }
  const v = VERDICT[review.verdict];
  return (
    <div className="space-y-4">
      <div className={cn("rounded-xl border p-4", v.box)}>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="font-semibold">{v.title}</p>
          <p className="text-sm text-muted-foreground">
            {new Date(review.created_at).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" })}
          </p>
        </div>
        <p className="mt-1 text-sm text-muted-foreground">{v.text}</p>
      </div>
      <ReviewChecksList checks={review.checks} />
      {review.ai?.overview && (
        <div className="text-sm">
          <p className="font-medium mb-0.5">Ce que contient le document</p>
          <p className="text-muted-foreground whitespace-pre-line">{review.ai.overview}</p>
        </div>
      )}
      <p className="text-xs text-muted-foreground">
        Le robot peut se tromper. Il compare seulement avec les ouvrages de votre bibliothèque, pas avec Internet.
      </p>
      <Button variant="outline" size="sm" onClick={onRun} className="gap-2"><RefreshCw className="h-4 w-4" /> Vérifier à nouveau</Button>
    </div>
  );
}
