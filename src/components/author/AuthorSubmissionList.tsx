import { useState } from "react";
import { Link } from "react-router-dom";
import { format } from "date-fns";
import { fr } from "date-fns/locale";
import { BookOpen, ChevronDown, ExternalLink, History, Pencil, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { toast } from "sonner";
import { Capacitor } from "@capacitor/core";
import { feeText } from "@/lib/author-messages";
import {
  usePublicationFee,
  authorErrorMessage, EDITABLE_STATUSES, SUBMISSION_STATUS, useDeleteDraft, useSubmissionEvents,
  type AuthorSubmission, type SubmissionStatus,
} from "@/hooks/useAuthorSpace";
import { cn } from "@/lib/utils";

const fmt = (d: string | null) => (d ? format(new Date(d), "d MMM yyyy à HH:mm", { locale: fr }) : "—");

export function StatusBadge({ status }: { status: string }) {
  const st = SUBMISSION_STATUS[status as SubmissionStatus] ?? SUBMISSION_STATUS.draft;
  return <Badge className={cn("font-medium border-0", st.className)}>{st.label}</Badge>;
}

export function SubmissionHistory({ submissionId }: { submissionId: string }) {
  const { data: events = [], isLoading } = useSubmissionEvents(submissionId);
  if (isLoading) return <p className="text-xs text-muted-foreground">Chargement…</p>;
  return (
    <ol className="relative border-l border-border ml-2 space-y-3">
      {events.map((ev) => (
        <li key={ev.id} className="ml-4">
          <span className="absolute -left-1.5 mt-1.5 h-3 w-3 rounded-full border-2 border-background bg-primary/60" />
          <div className="text-sm font-medium">
            {SUBMISSION_STATUS[ev.to_status as SubmissionStatus]?.label ?? ev.to_status}
            {ev.version > 1 && <span className="text-muted-foreground font-normal"> · version {ev.version}</span>}
          </div>
          <div className="text-xs text-muted-foreground">{fmt(ev.created_at)}</div>
          {ev.note && <p className="mt-1 text-sm whitespace-pre-line rounded bg-muted/50 p-2">{ev.note}</p>}
        </li>
      ))}
    </ol>
  );
}

function SubmissionItem({ sub, onEdit }: { sub: AuthorSubmission; onEdit: (s: AuthorSubmission) => void }) {
  const [open, setOpen] = useState(false);
  const del = useDeleteDraft();
  const status = sub.status as SubmissionStatus;
  const editable = EDITABLE_STATUSES.includes(status);
  const { data: fee } = usePublicationFee(sub.id, status === "approved");
  const toPay = status === "approved" && fee?.status === "requested" ? fee : null;

  return (
    <div className="rounded-xl border bg-card p-4 sm:p-5 space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h3 className="font-serif text-lg font-semibold leading-snug break-words">{sub.title}</h3>
          {sub.subtitle && <p className="text-sm text-muted-foreground break-words">{sub.subtitle}</p>}
          <p className="text-xs text-muted-foreground mt-1">
            <span className="font-mono">{sub.reference}</span>
            {sub.submitted_at && <> · soumis le {fmt(sub.submitted_at)}</>}
            {sub.version > 1 && <> · version {sub.version}</>}
          </p>
        </div>
        <StatusBadge status={status} />
      </div>
      <p className="text-sm text-muted-foreground">{toPay ? "Approuvé : il sera mis en ligne après le paiement des frais de publication." : SUBMISSION_STATUS[status]?.hint}</p>

      {toPay && (
        <div className="rounded-lg border border-primary/30 bg-primary/5 p-3 text-sm">
          <p className="font-semibold mb-1">Frais de publication : {feeText(Number(toPay.amount))} USD</p>
          {/* Dans l'appli, pas de coordonnées de paiement extérieur (règles des magasins d'applications). */}
          {Capacitor.isNativePlatform()
            ? <p>Les instructions sont dans l'e-mail que nous vous avons envoyé.</p>
            : <p className="whitespace-pre-line break-words">{toPay.message}</p>}
        </div>
      )}

      {status === "changes_requested" && sub.admin_note && (
        <div className="rounded-lg border border-orange-500/30 bg-orange-500/5 p-3 text-sm">
          <p className="font-semibold mb-1">Observations de l'équipe KMG</p>
          <p className="whitespace-pre-line">{sub.admin_note}</p>
        </div>
      )}
      {status === "rejected" && sub.rejection_reason && (
        <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm">
          <p className="font-semibold mb-1">Motif du refus</p>
          <p className="whitespace-pre-line">{sub.rejection_reason}</p>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {editable && (
          <Button size="sm" onClick={() => onEdit(sub)} className="gap-1.5">
            <Pencil className="h-4 w-4" /> {status === "draft" ? "Compléter et soumettre" : "Corriger et renvoyer"}
          </Button>
        )}
        {status === "published" && sub.publication_id && (
          <Button size="sm" variant="outline" asChild className="gap-1.5">
            <Link to={`/publication/${sub.publication_id}`}><ExternalLink className="h-4 w-4" /> Voir dans le catalogue</Link>
          </Button>
        )}
        {status !== "draft" && (
          <Button size="sm" variant="ghost" onClick={() => setOpen((o) => !o)} className="gap-1.5">
            <History className="h-4 w-4" /> Historique
            <ChevronDown className={cn("h-4 w-4 transition-transform", open && "rotate-180")} />
          </Button>
        )}
        {status === "draft" && !sub.contract_acceptance_id && (
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button size="sm" variant="ghost" className="gap-1.5 text-destructive hover:text-destructive">
                <Trash2 className="h-4 w-4" /> Supprimer
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Supprimer ce brouillon ?</AlertDialogTitle>
                <AlertDialogDescription>« {sub.title} » et ses fichiers seront supprimés définitivement.</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Annuler</AlertDialogCancel>
                <AlertDialogAction
                  className="bg-destructive hover:bg-destructive/90"
                  onClick={() => del.mutate(sub, {
                    onSuccess: () => toast.success("Brouillon supprimé"),
                    onError: (e) => toast.error(authorErrorMessage(e)),
                  })}
                >Supprimer</AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        )}
      </div>
      {open && <div className="pt-2"><SubmissionHistory submissionId={sub.id} /></div>}
    </div>
  );
}

export function AuthorSubmissionList({ submissions, onEdit, onNew }: {
  submissions: AuthorSubmission[]; onEdit: (s: AuthorSubmission) => void; onNew: () => void;
}) {
  if (submissions.length === 0) {
    return (
      <div className="rounded-xl border border-dashed p-10 text-center space-y-3">
        <BookOpen className="mx-auto h-10 w-10 text-muted-foreground/40" />
        <p className="text-muted-foreground">Vous n'avez encore soumis aucun ouvrage.</p>
        <Button onClick={onNew}>Soumettre un ouvrage</Button>
      </div>
    );
  }
  return <div className="space-y-4">{submissions.map((s) => <SubmissionItem key={s.id} sub={s} onEdit={onEdit} />)}</div>;
}
