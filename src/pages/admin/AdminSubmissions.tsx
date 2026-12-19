import { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { BACK_TO_DASHBOARD_STATE } from "@/lib/admin-nav";
import {
  Feather, LogOut, GraduationCap, ArrowLeft, Check, X, Eye, ScanSearch,
  Clock, CheckCircle, XCircle, Loader2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogFooter,
} from "@/components/ui/dialog";
import { useAuth } from "@/hooks/useAuth";
import { useQueryClient } from "@tanstack/react-query";
import { useAdminSubmissions, type Submission } from "@/hooks/useSubmissions";
import { notifyGoogle } from "@/lib/gsc";
import { ApprovalError, approveSubmission, rejectSubmission } from "@/lib/submission-approval";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { format } from "date-fns";
import { fr } from "date-fns/locale";
import { cn } from "@/lib/utils";
import { useRunStudentReview, useStudentReviews, type StudentReview } from "@/hooks/useStudentReview";
import { StudentReviewBadge, StudentReviewReport } from "@/components/admin/StudentReviewReport";
import { rejectionDraft } from "@/lib/rejection-draft";
import { SubmissionPdfDialog } from "@/components/publications/SubmissionPdfDialog";

const statusConfig: Record<string, { label: string; icon: typeof Clock; className: string }> = {
  pending: { label: "En attente", icon: Clock, className: "bg-amber-500/10 text-amber-600" },
  approved: { label: "Approuvé", icon: CheckCircle, className: "bg-green-500/10 text-green-600" },
  rejected: { label: "Refusé", icon: XCircle, className: "bg-destructive/10 text-destructive" },
};

export default function AdminSubmissions() {
  const { user, isAdmin, loading, signOut } = useAuth();
  const { data: submissions = [], isLoading } = useAdminSubmissions();
  const queryClient = useQueryClient();
  // `busyRef` bloque immédiatement un deuxième appui, avant même que l'écran ne se redessine.
  const busyRef = useRef(false);
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<Submission | null>(null);
  const [adminNote, setAdminNote] = useState("");
  const [action, setAction] = useState<"approve" | "reject" | null>(null);
  // Fichier affiché dans le lecteur intégré (au lieu d'un nouvel onglet souvent bloqué).
  const [viewing, setViewing] = useState<Submission | null>(null);
  // Vérification par le robot : rapport ouvert, vérifications en cours, confirmation demandée si problème sérieux.
  const { data: reviews = {} } = useStudentReviews(!!user && isAdmin);
  const runReview = useRunStudentReview();
  const [reviewing, setReviewing] = useState<Submission | null>(null);
  const [running, setRunning] = useState<string[]>([]);
  const [confirmed, setConfirmed] = useState(false);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="animate-pulse text-muted-foreground">Chargement...</div>
      </div>
    );
  }

  if (!user || !isAdmin) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background p-4">
        <div className="text-center">
          <h1 className="font-serif text-2xl font-bold mb-4">Accès non autorisé</h1>
          <Link to="/admin"><Button>Se connecter</Button></Link>
        </div>
      </div>
    );
  }

  const isStoragePath = (value: string) =>
    !!value && !value.startsWith("http://") && !value.startsWith("https://");

  // Lien de lecture : lien signé (10 min) pour un fichier du stockage privé, adresse telle quelle sinon.
  const submissionFileUrl = async (fileUrl: string): Promise<string> => {
    if (!isStoragePath(fileUrl)) return fileUrl;
    const { data, error } = await supabase.storage
      .from("submissions")
      .createSignedUrl(fileUrl, 60 * 60);
    if (error || !data) throw error ?? new Error("Lien indisponible");
    return data.signedUrl;
  };

  const verify = async (sub: Submission) => {
    if (running.includes(sub.id)) return;
    setRunning((r) => [...r, sub.id]);
    try {
      await runReview.mutateAsync(sub.id);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "La vérification n'a pas pu être faite.");
    } finally {
      setRunning((r) => r.filter((id) => id !== sub.id));
    }
  };

  const openReview = (sub: Submission) => {
    setReviewing(sub);
    if (!reviews[sub.id]) void verify(sub);
  };

  const openAction = (sub: Submission, next: "approve" | "reject") => {
    setReviewing(null);
    setConfirmed(false);
    setAdminNote(next === "reject" ? rejectionDraft(reviews[sub.id]?.checks ?? []) : "");
    setSelected(sub);
    setAction(next);
  };

  const closeDialog = () => {
    if (busyRef.current) return; // traitement en cours : on garde la fenêtre ouverte
    setSelected(null);
    setAction(null);
    setAdminNote("");
  };

  const handleAction = async () => {
    if (!selected || !action || busyRef.current || (needsConfirm && !confirmed)) return;
    busyRef.current = true;
    setBusy(true);
    try {
      if (action === "approve") {
        await approveSubmission(selected, adminNote);
        toast.success("Soumission approuvée et publiée !");
        notifyGoogle();
      } else {
        await rejectSubmission(selected, adminNote);
        toast.success("Soumission refusée.");
      }
      setSelected(null);
      setAction(null);
      setAdminNote("");
    } catch (e) {
      toast.error(e instanceof ApprovalError ? e.message : "Erreur lors du traitement. Vérifiez la connexion et réessayez.");
    } finally {
      busyRef.current = false;
      setBusy(false);
      for (const key of ["admin-submissions", "publications", "admin-publications"]) {
        queryClient.invalidateQueries({ queryKey: [key] });
      }
    }
  };

  const selectedReview: StudentReview | undefined = selected ? reviews[selected.id] : undefined;
  const needsConfirm = action === "approve" && selectedReview?.verdict === "blocking";

  const pendingCount = submissions.filter((s) => s.status === "pending").length;

  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-50 bg-secondary border-b border-border">
        <div className="container flex h-16 items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-full bg-primary text-primary-foreground flex items-center justify-center">
              <Feather className="h-5 w-5" />
            </div>
            <span className="font-serif font-bold text-secondary-foreground">
              Soumissions
            </span>
          </div>
          <div className="flex items-center gap-4">
            <Link to="/admin/dashboard" state={BACK_TO_DASHBOARD_STATE} className="text-secondary-foreground/70 hover:text-secondary-foreground text-sm flex items-center gap-1">
              <ArrowLeft className="h-4 w-4" />
              Dashboard
            </Link>
          </div>
        </div>
      </header>

      <div className="container py-8">
        <div className="flex items-center justify-between mb-6">
          <h1 className="font-serif text-2xl font-bold text-foreground flex items-center gap-3">
            <GraduationCap className="h-6 w-6 text-primary" />
            Soumissions étudiantes
            {pendingCount > 0 && (
              <Badge className="bg-amber-500/10 text-amber-600">{pendingCount} en attente</Badge>
            )}
          </h1>
        </div>

        <div className="bg-card rounded-xl border border-border overflow-hidden">
          {isLoading ? (
            <div className="p-8 text-center text-muted-foreground">Chargement...</div>
          ) : submissions.length === 0 ? (
            <div className="p-8 text-center text-muted-foreground">
              <GraduationCap className="h-12 w-12 mx-auto mb-4 opacity-30" />
              <p>Aucune soumission pour le moment.</p>
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Titre</TableHead>
                  <TableHead>Étudiant</TableHead>
                  <TableHead>Université</TableHead>
                  <TableHead>Catégorie</TableHead>
                  <TableHead className="text-center">Statut</TableHead>
                  <TableHead>Date</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {submissions.map((sub) => {
                  const st = statusConfig[sub.status] || statusConfig.pending;
                  const StIcon = st.icon;
                  return (
                    <TableRow key={sub.id}>
                      <TableCell className="font-medium max-w-[200px] truncate">
                        {sub.title}
                      </TableCell>
                      <TableCell className="text-muted-foreground">{sub.student_name}</TableCell>
                      <TableCell className="text-muted-foreground text-sm">{sub.university}</TableCell>
                      <TableCell>
                        <Badge variant="outline" className="text-xs">
                          {sub.category === "memoire" ? "Mémoire" : sub.category === "tfc" ? "TFC" : "Article"}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-center">
                        <Badge className={cn("gap-1", st.className)}>
                          <StIcon className="h-3 w-3" />
                          {st.label}
                        </Badge>
                        {reviews[sub.id] && <StudentReviewBadge verdict={reviews[sub.id].verdict} className="mt-1" />}
                      </TableCell>
                      <TableCell className="text-muted-foreground text-sm">
                        {format(new Date(sub.created_at), "dd/MM/yyyy", { locale: fr })}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex items-center justify-end gap-1">
                          {sub.file_url && (
                            <Button
                              variant="outline"
                              size="sm"
                              className="gap-1.5"
                              onClick={() => openReview(sub)}
                            >
                              {running.includes(sub.id)
                                ? <Loader2 className="h-4 w-4 animate-spin" />
                                : <ScanSearch className="h-4 w-4" />}
                              {running.includes(sub.id) ? "Vérification…" : reviews[sub.id] ? "Rapport" : "Vérifier"}
                            </Button>
                          )}
                          {sub.file_url && (
                            <Button
                              variant="ghost"
                              size="icon"
                              title="Voir le fichier"
                              onClick={() => setViewing(sub)}
                            >
                              <Eye className="h-4 w-4" />
                            </Button>
                          )}
                          {sub.status === "pending" && (
                            <>
                              <Button
                                variant="ghost"
                                size="icon"
                                className="text-green-600"
                                title="Approuver"
                                onClick={() => openAction(sub, "approve")}
                              >
                                <Check className="h-4 w-4" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon"
                                className="text-destructive"
                                title="Refuser"
                                onClick={() => openAction(sub, "reject")}
                              >
                                <X className="h-4 w-4" />
                              </Button>
                            </>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </div>
      </div>

      {/* Approve/Reject Dialog */}
      <Dialog open={!!selected && !!action} onOpenChange={(o) => !o && closeDialog()}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {action === "approve" ? "Approuver la soumission" : "Refuser la soumission"}
            </DialogTitle>
          </DialogHeader>
          {selected && (
            <div className="space-y-4">
              <div className="bg-muted/50 rounded-lg p-4 space-y-1 text-sm">
                <p><strong>Titre :</strong> {selected.title}</p>
                <p><strong>Étudiant :</strong> {selected.student_name}</p>
                <p><strong>Université :</strong> {selected.university}</p>
                <p><strong>Faculté :</strong> {selected.faculty}</p>
                <p><strong>Année :</strong> {selected.academic_year}</p>
              </div>
              {action === "approve" && !selectedReview && (
                <p className="text-sm text-muted-foreground">
                  Ce document n'a pas encore été vérifié par le robot. Nous vous conseillons de le vérifier avant de le publier.
                </p>
              )}
              {needsConfirm && (
                <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 space-y-2 text-sm">
                  <p className="font-medium">Le robot a trouvé un problème sérieux :</p>
                  <ul className="list-disc pl-5">
                    {selectedReview!.checks.filter((c) => c.level === "blocking").map((c, i) => <li key={i}>{c.label}</li>)}
                  </ul>
                  <label className="flex items-start gap-2 cursor-pointer">
                    <input type="checkbox" className="mt-1" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
                    J'ai contrôlé le document et je veux quand même le publier.
                  </label>
                </div>
              )}
              <div className="space-y-2">
                <label className="text-sm font-medium">
                  {action === "reject" ? "Motif du refus, visible par l'étudiant (modifiable)" : "Note (optionnelle)"}
                </label>
                <Textarea
                  value={adminNote}
                  onChange={(e) => setAdminNote(e.target.value)}
                  placeholder={
                    action === "approve"
                      ? "Félicitations pour votre travail..."
                      : "Raison du refus..."
                  }
                  rows={action === "reject" ? 6 : 3}
                  maxLength={500}
                />
              </div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={closeDialog} disabled={busy}>
              Annuler
            </Button>
            <Button
              onClick={handleAction}
              disabled={busy || (needsConfirm && !confirmed)}
              aria-busy={busy}
              className={action === "reject" ? "bg-destructive hover:bg-destructive/90" : ""}
            >
              {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {busy
                ? action === "approve" ? "Publication en cours…" : "Traitement…"
                : action === "approve"
                ? "Approuver et publier"
                : "Refuser"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Rapport du robot */}
      <Dialog open={!!reviewing} onOpenChange={(o) => !o && setReviewing(null)}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Vérification du document</DialogTitle>
            <DialogDescription>{reviewing?.title} — {reviewing?.student_name}</DialogDescription>
          </DialogHeader>
          {reviewing && (
            <StudentReviewReport
              review={reviews[reviewing.id]}
              running={running.includes(reviewing.id)}
              onRun={() => verify(reviewing)}
            />
          )}
          {reviewing && (
            <DialogFooter className="gap-2 sm:space-x-0">
              <Button variant="outline" className="gap-2" onClick={() => setViewing(reviewing)}>
                <Eye className="h-4 w-4" /> Lire le PDF
              </Button>
              {reviewing.status === "pending" && (
                <>
                  <Button variant="destructive" onClick={() => openAction(reviewing, "reject")}>Refuser…</Button>
                  <Button onClick={() => openAction(reviewing, "approve")}>Approuver…</Button>
                </>
              )}
            </DialogFooter>
          )}
        </DialogContent>
      </Dialog>

      {viewing?.file_url && (
        <SubmissionPdfDialog
          open
          onOpenChange={(o) => !o && setViewing(null)}
          title={viewing.title}
          getUrl={() => submissionFileUrl(viewing.file_url)}
        />
      )}
    </div>
  );
}
