import { AlertTriangle, Bot, CheckCircle2, Loader2, RefreshCw, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { deweyText } from "@/lib/catalog";
import type { ReviewCheck, ReviewLevel, SubmissionReview } from "@/hooks/useSubmissionReview";

const LEVEL = {
  ok: { icon: CheckCircle2, className: "text-emerald-600 dark:text-emerald-400" },
  warning: { icon: AlertTriangle, className: "text-amber-600 dark:text-amber-400" },
  blocking: { icon: XCircle, className: "text-destructive" },
} as const;

const VERDICT: Record<ReviewLevel, { title: string; text: string; box: string }> = {
  ok: {
    title: "Tout est en ordre",
    text: "Le robot n'a trouvé aucun problème. L'équipe KMG fera la relecture finale.",
    box: "border-emerald-500/40 bg-emerald-500/5",
  },
  warning: {
    title: "Quelques points à améliorer",
    text: "L'ouvrage peut être envoyé, mais corriger ces points facilitera sa validation.",
    box: "border-amber-500/40 bg-amber-500/5",
  },
  blocking: {
    title: "Points à corriger avant publication",
    text: "En l'état, l'équipe KMG ne pourra probablement pas publier l'ouvrage. Corrigez les points en rouge puis relancez la vérification.",
    box: "border-destructive/40 bg-destructive/5",
  },
};

/** Liste des contrôles du robot, les problèmes en premier. */
export function ReviewChecksList({ checks }: { checks: ReviewCheck[] }) {
  const order: Record<ReviewLevel, number> = { blocking: 0, warning: 1, ok: 2 };
  const sorted = [...checks].sort((a, b) => order[a.level] - order[b.level]);
  return (
    <ul className="space-y-2">
      {sorted.map((c, i) => {
        const L = LEVEL[c.level];
        return (
          <li key={`${c.id}-${i}`} className="flex gap-2.5 text-sm">
            <L.icon className={cn("h-4 w-4 mt-0.5 shrink-0", L.className)} aria-hidden />
            <div>
              <span className={cn(c.level !== "ok" && "font-medium")}>{c.label}</span>
              {c.detail && <p className="text-muted-foreground">{c.detail}</p>}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

interface Props {
  review: SubmissionReview | null | undefined;
  /** Chemin du PDF actuel : sert à signaler un rapport portant sur un ancien fichier. */
  currentPdfPath?: string | null;
  /** Vue administration : suggestions de catalogage et ouvrages proches. */
  adminView?: boolean;
  onRun?: () => void;
  running?: boolean;
  runLabel?: string;
  runDisabled?: boolean;
}

export function SubmissionReviewReport({ review, currentPdfPath, adminView, onRun, running, runLabel, runDisabled }: Props) {
  const runButton = onRun && (
    <Button type="button" variant="outline" onClick={onRun} disabled={running || runDisabled} className="gap-2">
      {running ? <Loader2 className="h-4 w-4 animate-spin" /> : review ? <RefreshCw className="h-4 w-4" /> : <Bot className="h-4 w-4" />}
      {running ? "Vérification en cours (jusqu'à 1 minute)…" : runLabel ?? (review ? "Relancer la vérification" : "Vérifier mon ouvrage")}
    </Button>
  );

  if (!review) {
    return (
      <div className="space-y-3">
        <p className="text-sm text-muted-foreground">
          Le robot de KMG contrôle le PDF, la couverture et la fiche, compare le texte aux ouvrages déjà publiés et lit le
          document pour repérer ce qui empêcherait sa publication.
        </p>
        {runButton}
      </div>
    );
  }

  const v = VERDICT[review.verdict];
  const stale = !!currentPdfPath && !!review.pdf_path && review.pdf_path !== currentPdfPath;

  return (
    <div className="space-y-4">
      <div className={cn("rounded-xl border p-4", v.box)}>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="font-semibold">{v.title}</p>
          <p className="text-sm text-muted-foreground">
            Note {review.score}/100 · {new Date(review.created_at).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" })}
          </p>
        </div>
        <p className="mt-1 text-sm text-muted-foreground">{v.text}</p>
        {stale && (
          <p className="mt-2 text-sm font-medium text-amber-700 dark:text-amber-400">
            Ce rapport porte sur un fichier précédent : relancez la vérification.
          </p>
        )}
      </div>

      <ReviewChecksList checks={review.checks} />

      {review.ai?.content_overview && (
        <div className="text-sm">
          <p className="font-medium mb-0.5">Ce que le robot a compris de l'ouvrage</p>
          <p className="text-muted-foreground whitespace-pre-line">{review.ai.content_overview}</p>
        </div>
      )}
      {review.ai?.quality_notes && review.ai.quality_notes.length > 0 && (
        <div className="text-sm">
          <p className="font-medium mb-0.5">Conseils de présentation</p>
          <ul className="list-disc pl-5 text-muted-foreground space-y-0.5">
            {review.ai.quality_notes.slice(0, 6).map((n, i) => <li key={i}>{n}</li>)}
          </ul>
        </div>
      )}

      {adminView && review.suggestions && (
        <div className="rounded-lg border p-3 text-sm space-y-1.5">
          <p className="font-medium">Catalogage proposé par le robot</p>
          {review.suggestions.dewey && <p><span className="text-muted-foreground">Discipline : </span>{deweyText(review.suggestions.dewey) ?? review.suggestions.dewey}</p>}
          {review.suggestions.keywords.length > 0 && <p><span className="text-muted-foreground">Mots-clés : </span>{review.suggestions.keywords.join(", ")}</p>}
          {review.suggestions.summary && <p className="whitespace-pre-line"><span className="text-muted-foreground">Résumé : </span>{review.suggestions.summary}</p>}
        </div>
      )}

      {adminView && review.similar_works.length > 0 && (
        <div className="text-sm">
          <p className="font-medium mb-0.5">Textes proches</p>
          <ul className="list-disc pl-5 text-muted-foreground">
            {review.similar_works.map((s, i) => <li key={i}>{s.title} — {Math.round(s.share * 100)} % du texte</li>)}
          </ul>
        </div>
      )}

      {runButton}
    </div>
  );
}
