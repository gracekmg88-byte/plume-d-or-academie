import { Bot, Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { ReviewChecksList } from "@/components/author/SubmissionReviewReport";
import type { ReviewLevel } from "@/hooks/useSubmissionReview";
import type { AuthorProfileReview } from "@/hooks/useAuthorProfileReview";

const BOX: Record<ReviewLevel, string> = {
  ok: "border-emerald-500/40 bg-emerald-500/5",
  warning: "border-amber-500/40 bg-amber-500/5",
  blocking: "border-destructive/40 bg-destructive/5",
};

const TEXT: Record<"author" | "admin", Record<ReviewLevel, { title: string; text: string }>> = {
  author: {
    ok: { title: "Votre profil est complet", text: "Le robot n'a trouvé aucun problème. L'équipe KMG va examiner votre demande." },
    warning: { title: "Quelques points à compléter", text: "Votre demande est bien enregistrée. Compléter ces points accélérera sa validation." },
    blocking: { title: "Points à corriger", text: "En l'état, votre demande ne pourra pas être acceptée. Corrigez les points en rouge dans le formulaire ci-dessous." },
  },
  admin: {
    ok: { title: "Profil conforme", text: "Tous les contrôles du robot sont au vert." },
    warning: { title: "Points à vérifier", text: "Le robot conseille de vérifier ces points avant de valider." },
    blocking: { title: "Profil non conforme", text: "Le robot déconseille de valider ce profil en l'état." },
  },
};

interface Props {
  review: AuthorProfileReview | null | undefined;
  view: "author" | "admin";
  /** Le robot n'a pas encore rendu son rapport sur la dernière version du profil. */
  waiting?: boolean;
  onRun?: () => void;
  running?: boolean;
}

export function AuthorProfileReviewReport({ review, view, waiting, onRun, running }: Props) {
  const runButton = onRun && (
    <Button type="button" variant="outline" size="sm" onClick={onRun} disabled={running} className="gap-2">
      {running ? <Loader2 className="h-4 w-4 animate-spin" /> : review ? <RefreshCw className="h-4 w-4" /> : <Bot className="h-4 w-4" />}
      {running ? "Vérification en cours…" : review ? "Relancer le robot" : "Lancer le robot"}
    </Button>
  );

  if (!review || waiting) {
    return (
      <div className="space-y-3">
        <p className="text-sm text-muted-foreground flex items-center gap-2">
          {waiting && <Loader2 className="h-4 w-4 animate-spin" />}
          {waiting
            ? "Le robot de KMG vérifie votre profil (quelques secondes)…"
            : "Le robot de KMG n'a pas encore vérifié ce profil."}
        </p>
        {!waiting && runButton}
      </div>
    );
  }

  const t = TEXT[view][review.verdict];
  return (
    <div className="space-y-3">
      <div className={cn("rounded-xl border p-3", BOX[review.verdict])}>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="font-semibold">{t.title}</p>
          <p className="text-xs text-muted-foreground">
            {view === "admin" && <>Note {review.score}/100 · </>}
            {new Date(review.created_at).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" })}
          </p>
        </div>
        <p className="mt-1 text-sm text-muted-foreground">{t.text}</p>
        {review.auto_approved && <p className="mt-1 text-sm font-medium">Profil validé automatiquement par le robot.</p>}
      </div>
      <ReviewChecksList checks={review.checks} />
      {view === "admin" && review.ai?.overview && (
        <div className="text-sm">
          <p className="font-medium mb-0.5">Avis de la lecture par l'IA</p>
          <p className="text-muted-foreground whitespace-pre-line">{review.ai.overview}</p>
        </div>
      )}
      {runButton}
    </div>
  );
}
