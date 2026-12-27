// Administration du programme auteurs (intégrée à l'administration existante) :
// ouvrages soumis (vérification, corrections, refus, approbation, publication), comptes auteurs,
// contrat de distribution (versions) et réglages du programme.
import { Fragment, useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { format } from "date-fns";
import { fr } from "date-fns/locale";
import {
  Activity, ArrowLeft, BookOpen, Calculator, Coins, Download, Lock, Wallet, Banknote, Check, ExternalLink, Eye, Feather, FileText, Loader2, PenLine, Rocket, ScrollText,
  Settings2, ShieldAlert, Undo2, Users, X,
} from "lucide-react";
import { notifyGoogle } from "@/lib/gsc";
import { BACK_TO_DASHBOARD_STATE } from "@/lib/admin-nav";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";
import { SubmissionPdfDialog } from "@/components/publications/SubmissionPdfDialog";
import { SubmissionReviewReport } from "@/components/author/SubmissionReviewReport";
import { PublicationFeePanel } from "@/components/admin/PublicationFeePanel";
import { RobotRemarksPanel } from "@/components/admin/RobotRemarksPanel";
import { ReadingStats } from "@/components/admin/ReadingStats";
import { AuthorProfileReviewReport } from "@/components/author/AuthorProfileReviewReport";
import { useLatestAuthorProfileReview, useRunAuthorProfileReview } from "@/hooks/useAuthorProfileReview";
import { useLatestSubmissionReview, useRunSubmissionReview } from "@/hooks/useSubmissionReview";
import {
  AUTHOR_STATUS, authorErrorMessage, signedSubmissionUrl, SUBMISSION_STATUS,
  usePublicationFee,
  useAdminActivateContract, useAdminAuthors, useAdminAuthorSettings, useAdminAuthorSubmissions, useAdminContracts,
  useAdminPublishSubmission, useAdminReviewSubmission, useAdminSaveAuthorSetting, useAdminSaveContractDraft,
  useAdminPools, useAdminStatements, useAdminRoyaltyAction, useAdminSubscriptionStats, formatUSD, periodLabel,
  type StatementBook, type Statement,
  useAdminWithdrawals, useAdminWithdrawalStatus, useAdminRecordPayment, useAdminAuthorBalance,
  WITHDRAWAL_STATUS, PAYOUT_METHODS, type AdminWithdrawalRow,
  useAdminSetAuthorStatus, useAdminReadingOverview, useAdminFlaggedSessions, useAdminInvalidateSession, currentPeriod,
  type AdminAuthorRow, type AdminSubmissionRow, type AuthorContract, type SubmissionStatus,
} from "@/hooks/useAuthorSpace";
import { StatusBadge, SubmissionHistory } from "@/components/author/AuthorSubmissionList";
import { authorPhone } from "@/lib/author-messages";
import { cn } from "@/lib/utils";
import { downloadStatementPdf } from "@/lib/statement-pdf";

const fmt = (d: string | null | undefined) => (d ? format(new Date(d), "dd/MM/yyyy HH:mm", { locale: fr }) : "—");
const LANG: Record<string, string> = { fr: "Français", en: "Anglais", ln: "Lingala", sw: "Swahili", kg: "Kikongo", lua: "Tshiluba", autre: "Autre" };
const TABS = ["ouvrages", "auteurs", "lectures", "remunerations", "retraits", "contrat", "reglages"] as const;

export default function AdminAuthorProgram() {
  const { user, isAdmin, loading } = useAuth();
  const [params, setParams] = useSearchParams();
  const tab = (TABS as readonly string[]).includes(params.get("onglet") ?? "") ? params.get("onglet")! : "ouvrages";

  if (loading) return <div className="min-h-screen flex items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>;
  if (!user || !isAdmin) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4 text-center">
        <div><h1 className="font-serif text-2xl font-bold mb-4">Accès non autorisé</h1><Link to="/admin"><Button>Se connecter</Button></Link></div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-50 bg-secondary border-b border-border pt-[env(safe-area-inset-top)]">
        <div className="container flex h-16 items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="h-9 w-9 shrink-0 rounded-full bg-primary text-primary-foreground flex items-center justify-center"><Feather className="h-5 w-5" /></div>
            <span className="font-serif font-bold text-secondary-foreground truncate">Programme auteurs</span>
          </div>
          <Link to="/admin/dashboard" state={BACK_TO_DASHBOARD_STATE} className="text-secondary-foreground/70 hover:text-secondary-foreground text-sm flex items-center gap-1 shrink-0">
            <ArrowLeft className="h-4 w-4" /> Dashboard
          </Link>
        </div>
      </header>
      <div className="container py-6 sm:py-8">
        <Tabs value={tab} onValueChange={(t) => setParams(t === "ouvrages" ? {} : { onglet: t }, { replace: true })}>
          <TabsList className="mb-6 flex h-auto w-full justify-start overflow-x-auto sm:w-auto sm:inline-flex [&>button]:shrink-0">
            <TabsTrigger value="ouvrages" className="gap-1.5"><BookOpen className="h-4 w-4 hidden sm:block" />Ouvrages</TabsTrigger>
            <TabsTrigger value="auteurs" className="gap-1.5"><Users className="h-4 w-4 hidden sm:block" />Auteurs</TabsTrigger>
            <TabsTrigger value="lectures" className="gap-1.5"><Activity className="h-4 w-4 hidden sm:block" />Lectures</TabsTrigger>
            <TabsTrigger value="remunerations" className="gap-1.5"><Coins className="h-4 w-4 hidden sm:block" />Rémunérations</TabsTrigger>
            <TabsTrigger value="retraits" className="gap-1.5"><Wallet className="h-4 w-4 hidden sm:block" />Retraits</TabsTrigger>
            <TabsTrigger value="contrat" className="gap-1.5"><ScrollText className="h-4 w-4 hidden sm:block" />Contrat</TabsTrigger>
            <TabsTrigger value="reglages" className="gap-1.5"><Settings2 className="h-4 w-4 hidden sm:block" />Réglages</TabsTrigger>
          </TabsList>
          <TabsContent value="ouvrages"><SubmissionsTab /></TabsContent>
          <TabsContent value="auteurs"><AuthorsTab /></TabsContent>
          <TabsContent value="lectures"><ReadingsTab /></TabsContent>
          <TabsContent value="remunerations"><RoyaltiesTab /></TabsContent>
          <TabsContent value="retraits"><WithdrawalsTab /></TabsContent>
          <TabsContent value="contrat"><ContractTab /></TabsContent>
          <TabsContent value="reglages"><SettingsTab /></TabsContent>
        </Tabs>
      </div>
    </div>
  );
}

/* =============================================================================== Ouvrages */

const FILTERS: { key: string; label: string; statuses: SubmissionStatus[] }[] = [
  { key: "todo", label: "À traiter", statuses: ["submitted", "under_review", "approved"] },
  { key: "changes", label: "Corrections", statuses: ["changes_requested"] },
  { key: "published", label: "Publiés", statuses: ["published"] },
  { key: "rejected", label: "Refusés", statuses: ["rejected"] },
  { key: "all", label: "Tous", statuses: ["submitted", "under_review", "changes_requested", "approved", "published", "rejected"] },
];

function SubmissionsTab() {
  const { data = [], isLoading } = useAdminAuthorSubmissions();
  const [filter, setFilter] = useState("todo");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const current = FILTERS.find((f) => f.key === filter)!;
  const list = data.filter((s) => current.statuses.includes(s.status as SubmissionStatus));
  const selected = data.find((s) => s.id === selectedId) ?? null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {FILTERS.map((f) => {
          const n = data.filter((s) => f.statuses.includes(s.status as SubmissionStatus)).length;
          return (
            <Button key={f.key} size="sm" variant={filter === f.key ? "default" : "outline"} onClick={() => setFilter(f.key)}>
              {f.label}{n > 0 && <span className="ml-1.5 opacity-70">{n}</span>}
            </Button>
          );
        })}
      </div>
      {isLoading ? (
        <div className="py-10 flex justify-center"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>
      ) : list.length === 0 ? (
        <div className="rounded-xl border border-dashed p-10 text-center text-muted-foreground">Aucun ouvrage dans cette liste.</div>
      ) : (
        <div className="grid gap-3">
          {list.map((s) => (
            <button key={s.id} onClick={() => setSelectedId(s.id)}
              className="text-left rounded-xl border bg-card p-4 hover:shadow-elegant transition-shadow flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
              <div className="min-w-0 flex-1">
                <div className="font-semibold break-words">{s.title}</div>
                <div className="text-xs text-muted-foreground">
                  <span className="font-mono">{s.reference}</span> · {s.author_name}
                  {s.author_profiles?.pen_name && s.author_profiles.pen_name !== s.author_name && ` (compte : ${s.author_profiles.pen_name})`}
                  {" · "}soumis le {fmt(s.submitted_at)}{s.version > 1 && ` · v${s.version}`}
                </div>
              </div>
              <StatusBadge status={s.status} />
            </button>
          ))}
        </div>
      )}
      {selected && <SubmissionReviewDialog sub={selected} onClose={() => setSelectedId(null)} />}
    </div>
  );
}

type ReviewAction = "under_review" | "changes_requested" | "approved" | "rejected";

function SubmissionReviewDialog({ sub, onClose }: { sub: AdminSubmissionRow; onClose: () => void }) {
  const { user } = useAuth();
  const review = useAdminReviewSubmission();
  const publish = useAdminPublishSubmission();
  const { data: robotReview, isLoading: robotLoading } = useLatestSubmissionReview(sub.id);
  const runRobot = useRunSubmissionReview();
  const [cover, setCover] = useState("");
  const [pdfOpen, setPdfOpen] = useState(false);
  const [action, setAction] = useState<ReviewAction | null>(null);
  const [note, setNote] = useState("");
  const [confirmPublish, setConfirmPublish] = useState<"publish" | "unpublish" | null>(null);
  const status = sub.status as SubmissionStatus;
  const own = !!user && sub.user_id === user.id;
  const { data: authors = [], isLoading: authorsLoading } = useAdminAuthors();
  const author = authors.find((a) => a.id === sub.author_profile_id);
  const { data: fee } = usePublicationFee(sub.id);
  const feeSettled = fee?.status === "paid" || fee?.status === "waived" || !!sub.published_at;
  const missing = authorsLoading ? "…" : "Non renseigné";

  useEffect(() => {
    let alive = true;
    setCover("");
    if (sub.cover_path) signedSubmissionUrl(sub.cover_path, 3600).then((u) => alive && setCover(u)).catch(() => undefined);
    return () => { alive = false; };
  }, [sub.cover_path]);

  const runReview = async () => {
    if (!action) return;
    try {
      await review.mutateAsync({ id: sub.id, status: action, note });
      toast.success(`Statut : ${SUBMISSION_STATUS[action].label}`);
      setAction(null); setNote("");
    } catch (e) { toast.error(authorErrorMessage(e)); }
  };

  const runPublish = async () => {
    if (!confirmPublish) return;
    try {
      await publish.mutateAsync({ id: sub.id, action: confirmPublish });
      toast.success(confirmPublish === "publish" ? "Ouvrage publié dans le catalogue" : "Ouvrage retiré du catalogue");
      notifyGoogle();
    } catch (e) { toast.error(authorErrorMessage(e)); }
    setConfirmPublish(null);
  };

  const needsNote = action === "changes_requested" || action === "rejected";
  const actions: { key: ReviewAction; label: string; icon: typeof Check; variant?: "outline" | "destructive" }[] = [];
  if (status === "submitted") actions.push({ key: "under_review", label: "Commencer la vérification", icon: Eye, variant: "outline" });
  if (status === "under_review") actions.push({ key: "approved", label: "Approuver", icon: Check });
  if (["submitted", "under_review", "approved"].includes(status)) {
    actions.push({ key: "changes_requested", label: "Demander des corrections", icon: PenLine, variant: "outline" });
    actions.push({ key: "rejected", label: "Refuser", icon: X, variant: "destructive" });
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-3xl max-h-[92dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="font-serif text-xl pr-6 break-words">{sub.title}</DialogTitle>
          <DialogDescription asChild><div className="flex flex-wrap items-center gap-2">
            <span className="font-mono">{sub.reference}</span> · version {sub.version} <StatusBadge status={status} />
          </div></DialogDescription>
        </DialogHeader>

        {own && (
          <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm flex gap-2">
            <ShieldAlert className="h-4 w-4 mt-0.5 text-destructive shrink-0" />
            C'est votre propre ouvrage : un autre administrateur doit le vérifier et le publier.
          </div>
        )}

        <div className="grid gap-5 sm:grid-cols-[160px_1fr]">
          <div className="space-y-2">
            {cover ? <img src={cover} alt="Couverture" className="w-40 rounded-lg border object-cover" /> : <div className="w-40 aspect-[2/3] rounded-lg border bg-muted" />}
            {sub.pdf_path && (
              <Button size="sm" variant="outline" className="w-40 gap-1.5"
                onClick={() => setPdfOpen(true)}>
                <FileText className="h-4 w-4" /> Ouvrir le PDF
              </Button>
            )}
            {sub.pdf_path && (
              <SubmissionPdfDialog open={pdfOpen} onOpenChange={setPdfOpen} title={sub.title}
                getUrl={() => signedSubmissionUrl(sub.pdf_path!, 3600)} />
            )}
            {cover && <a href={cover} target="_blank" rel="noopener noreferrer" className="block text-xs underline text-muted-foreground">Couverture en grand</a>}
          </div>
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-sm">
            {sub.subtitle && <><dt className="text-muted-foreground">Sous-titre</dt><dd>{sub.subtitle}</dd></>}
            <dt className="text-muted-foreground">Auteur</dt><dd>{sub.author_name}</dd>
            <dt className="text-muted-foreground">Téléphone</dt>
            <dd>{author?.phone ? <a href={`tel:${author.phone.replace(/[^\d+]/g, "")}`} className="underline">{author.phone}</a> : missing}</dd>
            <dt className="text-muted-foreground">E-mail</dt>
            <dd className="break-all">{author?.email ? <a href={`mailto:${author.email}`} className="underline">{author.email}</a> : missing}</dd>
            <dt className="text-muted-foreground">Lieu</dt>
            <dd>{[author?.city, author?.country].filter(Boolean).join(", ") || missing}</dd>
            <dt className="text-muted-foreground">Type</dt><dd className="capitalize">{sub.category}</dd>
            <dt className="text-muted-foreground">Catégorie</dt><dd>{sub.genre ?? "—"}</dd>
            <dt className="text-muted-foreground">Langue</dt><dd>{LANG[sub.language] ?? sub.language}</dd>
            <dt className="text-muted-foreground">Pages</dt><dd>{sub.page_count ?? "—"}</dd>
            <dt className="text-muted-foreground">Mots-clés</dt><dd>{sub.keywords.length ? sub.keywords.join(", ") : "—"}</dd>
            <dt className="text-muted-foreground">Soumis le</dt><dd>{fmt(sub.submitted_at)}</dd>
            <dt className="text-muted-foreground">Contrat</dt><dd>{sub.contract_acceptance_id ? "Accepté (date, version et empreinte enregistrées)" : "—"}</dd>
          </dl>
        </div>

        {sub.summary && <div><h4 className="text-sm font-semibold mb-1">Résumé</h4><p className="text-sm whitespace-pre-line">{sub.summary}</p></div>}
        {sub.author_bio && <div><h4 className="text-sm font-semibold mb-1">Biographie de l'auteur</h4><p className="text-sm whitespace-pre-line text-muted-foreground">{sub.author_bio}</p></div>}

        <div className="rounded-lg border p-3">
          <h4 className="text-sm font-semibold mb-2">Rapport du robot de vérification</h4>
          {robotLoading ? (
            <p className="text-sm text-muted-foreground">Chargement…</p>
          ) : (
            <SubmissionReviewReport
              review={robotReview}
              currentPdfPath={sub.pdf_path}
              adminView
              running={runRobot.isPending}
              runLabel={robotReview ? "Relancer la vérification" : "Lancer la vérification"}
              runDisabled={!sub.pdf_path}
              onRun={async () => {
                try {
                  await runRobot.mutateAsync({ submissionId: sub.id, trigger: "admin" });
                  toast.success("Vérification terminée");
                } catch (e) { toast.error(authorErrorMessage(e)); }
              }}
            />
          )}
          {!own && robotReview && (
            <RobotRemarksPanel key={`${robotReview.id}-${status}`} sub={sub} review={robotReview} phone={authorPhone(author?.phone, author?.country)} />
          )}
        </div>

        {!own && (
          <PublicationFeePanel sub={sub} fee={fee} phone={authorPhone(author?.phone, author?.country)} realPages={robotReview?.real_page_count}
            onSettled={() => { if (status === "approved") setConfirmPublish("publish"); }} />
        )}

        <div><h4 className="text-sm font-semibold mb-2">Historique</h4><SubmissionHistory submissionId={sub.id} /></div>

        {!own && (action ? (
          <div className="space-y-2 rounded-lg border p-3">
            <Label>{action === "changes_requested" ? "Corrections demandées (visibles par l'auteur) *" : action === "rejected" ? "Motif du refus (visible par l'auteur) *" : "Observation (facultative)"}</Label>
            <Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={4} maxLength={10000} />
            <div className="flex gap-2 justify-end">
              <Button variant="ghost" onClick={() => { setAction(null); setNote(""); }}>Annuler</Button>
              <Button onClick={runReview} disabled={review.isPending || (needsNote && !note.trim())}
                className={action === "rejected" ? "bg-destructive hover:bg-destructive/90" : ""}>
                {review.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Confirmer : {SUBMISSION_STATUS[action].label}
              </Button>
            </div>
          </div>
        ) : (
          <DialogFooter className="flex-col sm:flex-row gap-2 sm:justify-start sm:flex-wrap">
            {actions.map((a) => (
              <Button key={a.key} variant={a.variant ?? "default"} onClick={() => setAction(a.key)} className="gap-1.5">
                <a.icon className="h-4 w-4" />{a.label}
              </Button>
            ))}
            {status === "approved" && (
              <Button onClick={() => setConfirmPublish("publish")} className="gap-1.5" disabled={publish.isPending || !feeSettled}
                title={feeSettled ? undefined : "Les frais de publication ne sont pas encore payés"}>
                <Rocket className="h-4 w-4" />Publier dans le catalogue
              </Button>
            )}
            {status === "published" && sub.publication_id && (
              <>
                <Button variant="outline" asChild className="gap-1.5"><Link to={`/publication/${sub.publication_id}`} target="_blank"><ExternalLink className="h-4 w-4" />Voir la fiche</Link></Button>
                <Button variant="outline" onClick={() => setConfirmPublish("unpublish")} className="gap-1.5" disabled={publish.isPending}><Undo2 className="h-4 w-4" />Dépublier</Button>
              </>
            )}
          </DialogFooter>
        ))}

        <AlertDialog open={!!confirmPublish} onOpenChange={(o) => !o && setConfirmPublish(null)}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{confirmPublish === "publish" ? "Publier cet ouvrage ?" : "Retirer cet ouvrage du catalogue ?"}</AlertDialogTitle>
              <AlertDialogDescription>
                {confirmPublish === "publish"
                  ? "L'ouvrage sera ajouté au catalogue, réservé aux abonnés Premium, et ses pages lues compteront pour la rémunération de l'auteur. Comme pour toute nouvelle publication, tous les utilisateurs recevront une notification."
                  : "La fiche sera masquée du catalogue. L'ouvrage repassera à « Approuvé » et pourra être republié."}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Annuler</AlertDialogCancel>
              <AlertDialogAction onClick={runPublish}>{publish.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Confirmer</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </DialogContent>
    </Dialog>
  );
}

/* =============================================================================== Auteurs */

function AdminProfileRobot({ profileId }: { profileId: string }) {
  const { data: review, isLoading } = useLatestAuthorProfileReview(profileId);
  const run = useRunAuthorProfileReview();
  if (isLoading) return null;
  return (
    <div className="rounded-xl border p-3">
      <h4 className="text-sm font-semibold mb-2">Rapport du robot de vérification</h4>
      <AuthorProfileReviewReport review={review} view="admin" running={run.isPending}
        onRun={() => run.mutate(profileId, { onError: (e) => toast.error(e instanceof Error ? e.message : String(e)) })} />
    </div>
  );
}

function AuthorsTab() {
  const { data = [], isLoading } = useAdminAuthors();
  const { data: subs = [] } = useAdminAuthorSubmissions();
  const setStatus = useAdminSetAuthorStatus();
  const { user } = useAuth();
  const [selected, setSelected] = useState<AdminAuthorRow | null>(null);
  const [pending, setPending] = useState<"approved" | "suspended" | "rejected" | null>(null);
  const [note, setNote] = useState("");

  const run = async () => {
    if (!selected || !pending) return;
    try {
      await setStatus.mutateAsync({ id: selected.id, status: pending, note });
      toast.success(`${selected.pen_name} : ${AUTHOR_STATUS[pending].label}`);
      setSelected(null); setPending(null); setNote("");
    } catch (e) { toast.error(authorErrorMessage(e)); }
  };

  if (isLoading) return <div className="py-10 flex justify-center"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>;
  if (data.length === 0) return <div className="rounded-xl border border-dashed p-10 text-center text-muted-foreground">Aucune demande d'auteur pour le moment.</div>;

  const works = selected ? subs.filter((s) => s.author_profile_id === selected.id) : [];

  return (
    <div className="grid gap-3">
      {data.map((a) => {
        const st = AUTHOR_STATUS[a.status] ?? AUTHOR_STATUS.pending;
        return (
          <button key={a.id} onClick={() => { setSelected(a); setPending(null); setNote(""); }}
            className="text-left rounded-xl border bg-card p-4 hover:shadow-elegant transition-shadow flex flex-col sm:flex-row sm:items-center gap-2">
            <div className="min-w-0 flex-1">
              <div className="font-semibold">{a.pen_name}{a.legal_name && a.legal_name !== a.pen_name && <span className="font-normal text-muted-foreground"> ({a.legal_name})</span>}</div>
              <div className="text-xs text-muted-foreground break-all">{a.email ?? "compte supprimé"} · demande du {fmt(a.created_at)} · {a.submissions_count} ouvrage(s) soumis, {a.published_count} publié(s)</div>
            </div>
            <Badge className={cn("border-0 w-fit", st.className)}>{st.label}</Badge>
          </button>
        );
      })}

      {selected && (
        <Dialog open onOpenChange={(o) => !o && setSelected(null)}>
          <DialogContent className="max-w-2xl max-h-[92dvh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="font-serif text-xl">{selected.pen_name}</DialogTitle>
              <DialogDescription asChild><div><Badge className={cn("border-0", AUTHOR_STATUS[selected.status]?.className)}>{AUTHOR_STATUS[selected.status]?.label}</Badge></div></DialogDescription>
            </DialogHeader>
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-sm">
              <dt className="text-muted-foreground">Nom complet</dt><dd>{selected.legal_name ?? "—"}</dd>
              <dt className="text-muted-foreground">E-mail</dt><dd className="break-all">{selected.email ?? "—"}</dd>
              <dt className="text-muted-foreground">Téléphone</dt><dd>{selected.phone ?? "—"}</dd>
              <dt className="text-muted-foreground">Lieu</dt><dd>{[selected.city, selected.country].filter(Boolean).join(", ") || "—"}</dd>
              <dt className="text-muted-foreground">Demande</dt><dd>{fmt(selected.created_at)}</dd>
              <dt className="text-muted-foreground">Dernière décision</dt><dd>{fmt(selected.reviewed_at)}</dd>
            </dl>
            <AdminProfileRobot profileId={selected.id} />
            {selected.biography && <div><h4 className="text-sm font-semibold mb-1">Biographie</h4><p className="text-sm whitespace-pre-line">{selected.biography}</p></div>}
            {selected.admin_note && <div><h4 className="text-sm font-semibold mb-1">Observation envoyée</h4><p className="text-sm whitespace-pre-line text-muted-foreground">{selected.admin_note}</p></div>}
            <div>
              <h4 className="text-sm font-semibold mb-2">Ouvrages</h4>
              {works.length === 0 ? <p className="text-sm text-muted-foreground">Aucun ouvrage soumis.</p> : (
                <ul className="space-y-1.5 text-sm">{works.map((w) => (
                  <li key={w.id} className="flex items-center justify-between gap-2"><span className="truncate">{w.title}</span><StatusBadge status={w.status} /></li>
                ))}</ul>
              )}
              <AuthorBalanceLine authorProfileId={selected.id} />
              <p className="text-xs text-muted-foreground mt-2">Lectures : onglet « Lectures ». Revenus et relevés : onglet « Rémunérations ». Demandes : onglet « Retraits ».</p>
            </div>
            {selected.user_id === user?.id ? (
              <p className="text-sm text-muted-foreground">C'est votre propre compte : un autre administrateur doit le valider.</p>
            ) : pending ? (
              <div className="space-y-2 rounded-lg border p-3">
                <Label>Message pour l'auteur {pending === "approved" ? "(facultatif)" : "(recommandé)"}</Label>
                <Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} maxLength={4000} />
                <div className="flex justify-end gap-2">
                  <Button variant="ghost" onClick={() => setPending(null)}>Annuler</Button>
                  <Button onClick={run} disabled={setStatus.isPending}>{setStatus.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Confirmer : {AUTHOR_STATUS[pending].label}</Button>
                </div>
              </div>
            ) : (
              <DialogFooter className="flex-col sm:flex-row gap-2 sm:justify-start">
                {selected.status !== "approved" && <Button onClick={() => setPending("approved")} className="gap-1.5"><Check className="h-4 w-4" />{selected.status === "suspended" ? "Réactiver" : "Valider l'auteur"}</Button>}
                {selected.status === "pending" && <Button variant="outline" onClick={() => setPending("rejected")} className="gap-1.5"><X className="h-4 w-4" />Refuser la demande</Button>}
                {selected.status === "approved" && <Button variant="destructive" onClick={() => setPending("suspended")}>Suspendre le compte</Button>}
              </DialogFooter>
            )}
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}

/* =============================================================================== Lectures */

function shiftPeriod(period: string, months: number) {
  const [y, m] = period.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + months, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-01`;
}

function ReadingsTab() {
  const [period, setPeriod] = useState(currentPeriod());
  const { data: rows = [], isLoading } = useAdminReadingOverview(period);
  const { data: flagged = [], isLoading: flaggedLoading } = useAdminFlaggedSessions();
  const invalidate = useAdminInvalidateSession();
  const [target, setTarget] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const label = format(new Date(`${period}T12:00:00Z`), "MMMM yyyy", { locale: fr });
  const totals = rows.reduce(
    (t, r) => ({ pages: t.pages + Number(r.eligible_pages), sessions: t.sessions + Number(r.sessions), flagged: t.flagged + Number(r.flagged_sessions) }),
    { pages: 0, sessions: 0, flagged: 0 },
  );
  const isCurrent = period === currentPeriod();

  const run = async () => {
    if (!target) return;
    try {
      const n = await invalidate.mutateAsync({ sessionId: target, reason });
      toast.success(`${n} page(s) déclarée(s) non admissible(s)`);
      setTarget(null); setReason("");
    } catch (e) { toast.error(authorErrorMessage(e)); }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2">
        <Button size="sm" variant="outline" aria-label="Mois précédent" onClick={() => setPeriod(shiftPeriod(period, -1))}>&lsaquo;</Button>
        <span className="font-medium capitalize min-w-36 text-center">{label}</span>
        <Button size="sm" variant="outline" aria-label="Mois suivant" disabled={isCurrent} onClick={() => setPeriod(shiftPeriod(period, 1))}>&rsaquo;</Button>
      </div>
      <div className="grid grid-cols-3 gap-3">
        <div className="rounded-xl border bg-card p-4"><div className="text-xs text-muted-foreground">Pages admissibles</div><div className="text-2xl font-bold">{totals.pages}</div></div>
        <div className="rounded-xl border bg-card p-4"><div className="text-xs text-muted-foreground">Sessions suivies</div><div className="text-2xl font-bold">{totals.sessions}</div></div>
        <div className="rounded-xl border bg-card p-4"><div className="text-xs text-muted-foreground">Sessions signalées</div><div className="text-2xl font-bold">{totals.flagged}</div></div>
      </div>

      <div>
        <h3 className="font-serif text-lg font-semibold mb-1">Pages rémunérées</h3>
        <p className="text-xs text-muted-foreground mb-2">
          Seules comptent les pages lues par des abonnés Premium. Toutes les lectures sont dans « Lecture des ouvrages d'auteurs », plus bas.
        </p>
        {isLoading ? <Loader2 className="h-5 w-5 animate-spin text-primary" /> : rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">Aucun ouvrage du programme auteurs n'est encore publié.</p>
        ) : (
          <div className="rounded-xl border overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-left">
                <tr>
                  <th className="p-3">Ouvrage</th><th className="p-3 text-right">Pages admissibles</th>
                  <th className="p-3 text-right">Lecteurs uniques</th><th className="p-3 text-right">Sessions</th><th className="p-3 text-right">Signalées</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.publication_id} className="border-t">
                    <td className="p-3"><div className="font-medium">{r.title}</div><div className="text-xs text-muted-foreground">{r.author_name}</div></td>
                    <td className="p-3 text-right tabular-nums">
                      {r.eligible_pages}
                      {Number(r.pages_counted) !== Number(r.eligible_pages) && <span className="text-xs text-muted-foreground"> / {r.pages_counted}</span>}
                    </td>
                    <td className="p-3 text-right tabular-nums">{r.unique_readers}</td>
                    <td className="p-3 text-right tabular-nums">{r.sessions}</td>
                    <td className="p-3 text-right tabular-nums">{r.flagged_sessions}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div>
        <h3 className="font-serif text-lg font-semibold mb-1">Sessions signalées</h3>
        <p className="text-xs text-muted-foreground mb-3">
          Détectées automatiquement : temps déclaré supérieur au temps écoulé, lectures simultanées, rythme anormal, page inexistante.
          Leurs signaux suivants ne comptent plus. Vous pouvez aussi déclarer non admissibles les pages déjà comptées, avec un motif.
        </p>
        {flaggedLoading ? <Loader2 className="h-5 w-5 animate-spin text-primary" /> : flagged.length === 0 ? (
          <p className="text-sm text-muted-foreground">Aucune session suspecte.</p>
        ) : (
          <div className="grid gap-2">
            {flagged.map((f) => (
              <div key={f.session_id} className="rounded-xl border bg-card p-3 text-sm flex flex-col sm:flex-row sm:items-center gap-2">
                <div className="min-w-0 flex-1">
                  <div className="font-medium break-words">{f.title ?? "—"} · <span className="text-muted-foreground break-all">{f.reader_email ?? "compte supprimé"}</span></div>
                  <div className="text-xs text-muted-foreground">{fmt(f.started_at)} · {f.platform ?? "?"} · {f.events_count} signal(aux) · {f.eligible_pages} page(s) encore admissible(s)</div>
                  <div className="text-xs text-destructive">{f.flag_reasons.join(" · ")}</div>
                </div>
                {Number(f.eligible_pages) > 0 && (
                  <Button size="sm" variant="outline" onClick={() => { setTarget(f.session_id); setReason(""); }}>Invalider les pages</Button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      <ReadingStats authorsOnly title="Lecture des ouvrages d'auteurs" />

      <AlertDialog open={!!target} onOpenChange={(o) => !o && setTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Déclarer ces pages non admissibles ?</AlertDialogTitle>
            <AlertDialogDescription>
              Les pages restent enregistrées mais ne compteront pas dans la rémunération. Impossible après la clôture du mois.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <Textarea value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Motif (obligatoire)" rows={3} />
          <AlertDialogFooter>
            <AlertDialogCancel>Annuler</AlertDialogCancel>
            <AlertDialogAction disabled={reason.trim().length < 5 || invalidate.isPending} onClick={(e) => { e.preventDefault(); void run(); }}>
              Confirmer
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/* =============================================================================== Rémunérations */

const PROVIDERS: Record<string, string> = { opt_gateway: "Mobile money / carte (OPT)", google_play: "Google Play", app_store: "App Store", partenariat: "Universités partenaires" };

function Figure({ label, value, hint, strong }: { label: string; value: string | number; hint?: string; strong?: boolean }) {
  return (
    <div className={cn("rounded-xl border p-4", strong ? "bg-primary/5 border-primary/30" : "bg-card")}>
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="mt-1 text-xl font-bold tabular-nums">{value}</div>
      {hint && <div className="text-xs text-muted-foreground mt-0.5">{hint}</div>}
    </div>
  );
}

function RoyaltiesTab() {
  const [period, setPeriod] = useState(shiftPeriod(currentPeriod(), -1));
  const { data: pools = [] } = useAdminPools();
  const { data: statements = [], isLoading: stLoading } = useAdminStatements(period);
  const { data: subs, isLoading: subsLoading } = useAdminSubscriptionStats(period);
  const action = useAdminRoyaltyAction();
  const [confirmClose, setConfirmClose] = useState(false);
  const pool = pools.find((p) => p.period === period);
  const isCurrent = period === currentPeriod();
  const closed = pool?.status === "closed";
  const details = (pool?.details ?? {}) as { rounding_remainder?: number; undistributed_reason?: string | null };

  const run = async (kind: "calculate" | "close") => {
    try {
      await action.mutateAsync({ period, action: kind });
      toast.success(kind === "close" ? `Mois de ${periodLabel(period)} clôturé : relevés envoyés aux auteurs` : "Calcul effectué");
    } catch (e) { toast.error(authorErrorMessage(e)); }
    setConfirmClose(false);
  };

  const download = async (st: Statement) => {
    try { await downloadStatementPdf(st); } catch { toast.error("Téléchargement impossible"); }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="outline" aria-label="Mois précédent" onClick={() => setPeriod(shiftPeriod(period, -1))}>&lsaquo;</Button>
        <span className="font-medium capitalize min-w-36 text-center">{periodLabel(period)}</span>
        <Button size="sm" variant="outline" aria-label="Mois suivant" disabled={isCurrent} onClick={() => setPeriod(shiftPeriod(period, 1))}>&rsaquo;</Button>
        {pool && <Badge className={cn("border-0 ml-1", closed ? "bg-primary/15 text-primary" : "bg-amber-500/10 text-amber-700 dark:text-amber-300")}>{closed ? "Clôturé" : "Calcul provisoire"}</Badge>}
        {isCurrent && <span className="text-xs text-muted-foreground">Mois en cours : calcul provisoire seulement</span>}
      </div>

      {/* Abonnements (vraies données de paiement) */}
      <section className="space-y-3">
        <h3 className="font-serif text-lg font-semibold">Abonnements</h3>
        {subsLoading || !subs ? <Loader2 className="h-5 w-5 animate-spin text-primary" /> : (
          <>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <Figure label="Abonnés actifs (aujourd'hui)" value={subs.active_now} />
              <Figure label="Nouveaux abonnés du mois" value={subs.new_in_month} />
              <Figure label="Abonnements expirés du mois" value={subs.expired_in_month} />
              <Figure label="Paiements échoués du mois" value={subs.payments_failed} />
            </div>
            <div className="grid gap-3 lg:grid-cols-2">
              <div className="rounded-xl border bg-card p-4 text-sm space-y-1.5">
                <div className="font-medium mb-1">Revenus des abonnements du mois</div>
                {Object.entries(subs.revenue.by_provider).length === 0 && <div className="text-muted-foreground">Aucun paiement encaissé.</div>}
                {Object.entries(subs.revenue.by_provider).map(([k, v]) => (
                  <div key={k} className="flex justify-between gap-2"><span>{PROVIDERS[k] ?? k} · {v.payments} paiement{v.payments > 1 ? "s" : ""}</span><span className="tabular-nums">{formatUSD(v.gross)}</span></div>
                ))}
                <div className="flex justify-between gap-2 border-t pt-1.5"><span>Total encaissé</span><span className="tabular-nums font-medium">{formatUSD(subs.revenue.gross)}</span></div>
              </div>
              <div className="rounded-xl border bg-card p-4 text-sm space-y-1.5">
                <div className="font-medium mb-1">Abonnés actifs par formule</div>
                {Object.entries(subs.by_plan).length === 0 ? <div className="text-muted-foreground">Aucun abonné actif.</div> :
                  Object.entries(subs.by_plan).map(([k, v]) => <div key={k} className="flex justify-between"><span>{k}</span><span className="tabular-nums">{v}</span></div>)}
                <Link to="/admin/premium" className="inline-block text-xs underline text-muted-foreground pt-1">Historique des transactions (Premium → Paiements)</Link>
              </div>
            </div>
          </>
        )}
      </section>

      {/* Fonds du mois */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-serif text-lg font-semibold">Rémunération des auteurs</h3>
          {!closed && (
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" className="gap-1.5" disabled={action.isPending} onClick={() => run("calculate")}>
                {action.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Calculator className="h-4 w-4" />}{pool ? "Recalculer" : "Calculer"}
              </Button>
              {!isCurrent && (
                <Button size="sm" className="gap-1.5" disabled={action.isPending || !pool} onClick={() => setConfirmClose(true)}>
                  <Lock className="h-4 w-4" />Clôturer le mois
                </Button>
              )}
            </div>
          )}
        </div>
        {!pool ? (
          <p className="text-sm text-muted-foreground">Aucun calcul pour ce mois. « Calculer » établit le fonds et des relevés provisoires (modifiables jusqu'à la clôture).</p>
        ) : (
          <>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <Figure label="Revenus encaissés" value={formatUSD(pool.gross_revenue)} />
              <Figure label="Commissions et remboursements" value={formatUSD(Number(pool.channel_fees) + Number(pool.other_deductions))} />
              <Figure label="Revenus nets admissibles" value={formatUSD(pool.net_eligible_revenue)} strong />
              <Figure label="Auteurs rémunérés" value={pool.authors_count} />
              <Figure label={`Fonds des auteurs (${Math.round(Number(pool.author_share_rate) * 100)} %)`} value={formatUSD(pool.author_fund)} strong />
              <Figure label={`Part KMG (${100 - Math.round(Number(pool.author_share_rate) * 100)} %)`} value={formatUSD(pool.kmg_share)} />
              <Figure label="Pages lues (total)" value={pool.total_pages_read} />
              <Figure label="Pages admissibles" value={pool.eligible_pages} />
            </div>
            <p className="text-xs text-muted-foreground">
              {pool.calculated_at && `Calculé le ${fmt(pool.calculated_at)}. `}
              {pool.closed_at && `Clôturé le ${fmt(pool.closed_at)}. `}
              {Number(details.rounding_remainder ?? 0) > 0 && `Reliquat d'arrondi non distribué : ${formatUSD(details.rounding_remainder)}. `}
              {details.undistributed_reason && `${details.undistributed_reason} : fonds non distribué. `}
              Chaque calcul est inscrit au journal avec les réglages utilisés.
            </p>
          </>
        )}

        {stLoading ? <Loader2 className="h-5 w-5 animate-spin text-primary" /> : statements.length > 0 && (
          <div className="rounded-xl border overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-left">
                <tr><th className="p-3">#</th><th className="p-3">Auteur</th><th className="p-3 text-right">Pages admissibles</th><th className="p-3 text-right">Part</th><th className="p-3 text-right">Rémunération</th><th className="p-3" /></tr>
              </thead>
              <tbody>
                {statements.map((st, i) => {
                  const books = (Array.isArray(st.books) ? st.books : []) as unknown as StatementBook[];
                  return (
                    <tr key={st.id} className="border-t align-top">
                      <td className="p-3 text-muted-foreground">{i + 1}</td>
                      <td className="p-3"><div className="font-medium">{st.author_name}</div><div className="text-xs text-muted-foreground">{books.map((b) => `${b.title} (${b.eligible_pages})`).join(" · ")}</div></td>
                      <td className="p-3 text-right tabular-nums">{st.eligible_pages}</td>
                      <td className="p-3 text-right tabular-nums">{(Number(st.share_ratio) * 100).toLocaleString("fr-FR", { maximumFractionDigits: 2 })} %</td>
                      <td className="p-3 text-right tabular-nums font-medium whitespace-nowrap">{formatUSD(st.amount_earned)}</td>
                      <td className="p-3 text-right">{st.status === "closed" && <Button size="icon" variant="ghost" aria-label="Relevé PDF" onClick={() => download(st)}><Download className="h-4 w-4" /></Button>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {pools.length > 0 && (
        <section className="space-y-2">
          <h3 className="font-serif text-lg font-semibold">Historique</h3>
          <div className="rounded-xl border overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 text-left"><tr><th className="p-3">Mois</th><th className="p-3 text-right">Revenus nets</th><th className="p-3 text-right">Fonds auteurs</th><th className="p-3 text-right">Pages admissibles</th><th className="p-3">Statut</th></tr></thead>
              <tbody>{pools.map((p) => (
                <tr key={p.id} className="border-t cursor-pointer hover:bg-muted/30" onClick={() => setPeriod(p.period)}>
                  <td className="p-3 capitalize">{periodLabel(p.period)}</td>
                  <td className="p-3 text-right tabular-nums">{formatUSD(p.net_eligible_revenue)}</td>
                  <td className="p-3 text-right tabular-nums">{formatUSD(p.author_fund)}</td>
                  <td className="p-3 text-right tabular-nums">{p.eligible_pages}</td>
                  <td className="p-3">{p.status === "closed" ? "Clôturé" : "Provisoire"}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        </section>
      )}

      <AlertDialog open={confirmClose} onOpenChange={setConfirmClose}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Clôturer {periodLabel(period)} ?</AlertDialogTitle>
            <AlertDialogDescription>
              Le mois est recalculé une dernière fois sur les données actuelles, puis figé : les relevés ne pourront plus
              être modifiés (une correction passera par un ajustement motivé). Les montants deviennent disponibles au
              retrait et chaque auteur reçoit une notification.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Annuler</AlertDialogCancel>
            <AlertDialogAction onClick={(e) => { e.preventDefault(); void run("close"); }} disabled={action.isPending}>
              {action.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Clôturer
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/* =============================================================================== Retraits */

function AuthorBalanceLine({ authorProfileId }: { authorProfileId: string }) {
  const { data: b } = useAdminAuthorBalance(authorProfileId);
  if (!b) return null;
  return (
    <div className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
      <div className="rounded-lg border p-2"><div className="text-muted-foreground">Revenus</div><div className="font-semibold tabular-nums">{formatUSD(Number(b.earned) + Number(b.adjustments))}</div></div>
      <div className="rounded-lg border p-2"><div className="text-muted-foreground">Disponible</div><div className="font-semibold tabular-nums">{formatUSD(b.available)}</div></div>
      <div className="rounded-lg border p-2"><div className="text-muted-foreground">En cours</div><div className="font-semibold tabular-nums">{formatUSD(b.in_progress)}</div></div>
      <div className="rounded-lg border p-2"><div className="text-muted-foreground">Payé</div><div className="font-semibold tabular-nums">{formatUSD(b.paid)}</div></div>
    </div>
  );
}

const DETAIL_LABELS: Record<string, string> = { phone: "Numéro", bank: "Banque", account: "Compte / IBAN", swift: "SWIFT/BIC", details: "Coordonnées" };

function WithdrawalsTab() {
  const { data = [], isLoading } = useAdminWithdrawals();
  const [filter, setFilter] = useState<"todo" | "paid" | "rejected" | "all">("todo");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const list = data.filter((w) => filter === "all" || (filter === "todo" ? ["pending", "processing", "approved"].includes(w.status) : w.status === filter));
  const selected = data.find((w) => w.id === selectedId) ?? null;
  const counts = { todo: data.filter((w) => ["pending", "processing", "approved"].includes(w.status)).length };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {([["todo", `À traiter${counts.todo ? ` ${counts.todo}` : ""}`], ["paid", "Payés"], ["rejected", "Rejetés"], ["all", "Tous"]] as const).map(([k, l]) => (
          <Button key={k} size="sm" variant={filter === k ? "default" : "outline"} onClick={() => setFilter(k)}>{l}</Button>
        ))}
      </div>
      {isLoading ? <div className="py-10 flex justify-center"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div> : list.length === 0 ? (
        <div className="rounded-xl border border-dashed p-10 text-center text-muted-foreground">Aucune demande dans cette liste.</div>
      ) : (
        <div className="grid gap-2">
          {list.map((w) => {
            const st = WITHDRAWAL_STATUS[w.status];
            return (
              <button key={w.id} onClick={() => setSelectedId(w.id)} className="text-left rounded-xl border bg-card p-4 hover:shadow-elegant transition-shadow flex flex-col sm:flex-row sm:items-center gap-2">
                <div className="min-w-0 flex-1">
                  <div className="font-semibold tabular-nums">{formatUSD(w.amount)} · {w.pen_name}</div>
                  <div className="text-xs text-muted-foreground"><span className="font-mono">{w.reference}</span> · {PAYOUT_METHODS[w.method] ?? w.method} · demandé le {fmt(w.created_at)}</div>
                </div>
                <Badge className={cn("border-0 w-fit", st.className)}>{st.label}</Badge>
              </button>
            );
          })}
        </div>
      )}
      {selected && <WithdrawalDialog w={selected} onClose={() => setSelectedId(null)} />}
    </div>
  );
}

function WithdrawalDialog({ w, onClose }: { w: AdminWithdrawalRow; onClose: () => void }) {
  const setStatus = useAdminWithdrawalStatus();
  const record = useAdminRecordPayment();
  const [mode, setMode] = useState<"reject" | "pay" | null>(null);
  const [note, setNote] = useState("");
  const [pay, setPay] = useState({ method: PAYOUT_METHODS[w.method] ?? w.method, reference: "", paidAt: new Date().toISOString().slice(0, 10), confirmed: false });
  const st = WITHDRAWAL_STATUS[w.status];

  const change = async (status: "processing" | "approved" | "rejected") => {
    try {
      await setStatus.mutateAsync({ id: w.id, status, note: status === "rejected" ? note : undefined });
      toast.success(`Demande ${w.reference} : ${WITHDRAWAL_STATUS[status].label}`);
      setMode(null);
    } catch (e) { toast.error(authorErrorMessage(e)); }
  };
  const savePayment = async () => {
    try {
      await record.mutateAsync({ id: w.id, method: pay.method, reference: pay.reference, paidAt: `${pay.paidAt}T12:00:00`, note });
      toast.success("Paiement enregistré : l'auteur est notifié");
      setMode(null);
    } catch (e) { toast.error(authorErrorMessage(e)); }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-xl max-h-[92dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="font-serif text-xl">Retrait de {formatUSD(w.amount)}</DialogTitle>
          <DialogDescription asChild><div className="flex flex-wrap items-center gap-2"><span className="font-mono">{w.reference}</span><Badge className={cn("border-0", st.className)}>{st.label}</Badge></div></DialogDescription>
        </DialogHeader>
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-sm">
          <dt className="text-muted-foreground">Auteur</dt><dd>{w.pen_name}{w.legal_name && ` (${w.legal_name})`}</dd>
          <dt className="text-muted-foreground">E-mail</dt><dd className="break-all">{w.email ?? "—"}</dd>
          <dt className="text-muted-foreground">Moyen</dt><dd>{PAYOUT_METHODS[w.method] ?? w.method}</dd>
          <dt className="text-muted-foreground">Bénéficiaire</dt><dd>{w.beneficiary_name}</dd>
          {Object.entries(w.payment_details ?? {}).map(([k, v]) => (<Fragment key={k}><dt className="text-muted-foreground">{DETAIL_LABELS[k] ?? k}</dt><dd className="font-mono break-all">{v}</dd></Fragment>))}
          <dt className="text-muted-foreground">Demandé le</dt><dd>{fmt(w.created_at)}</dd>
          {w.paid_at && <><dt className="text-muted-foreground">Payé le</dt><dd>{fmt(w.paid_at)} · {w.payment_method} · réf. <span className="font-mono">{w.payment_reference}</span></dd></>}
          {w.admin_note && <><dt className="text-muted-foreground">Observation</dt><dd className="whitespace-pre-line">{w.admin_note}</dd></>}
        </dl>
        <div className="rounded-lg bg-muted/50 p-3 text-sm grid grid-cols-3 gap-2">
          <div><div className="text-xs text-muted-foreground">Solde disponible</div><div className="font-semibold tabular-nums">{formatUSD(w.available)}</div></div>
          <div><div className="text-xs text-muted-foreground">En cours (dont celle-ci)</div><div className="font-semibold tabular-nums">{formatUSD(w.in_progress)}</div></div>
          <div><div className="text-xs text-muted-foreground">Déjà payé</div><div className="font-semibold tabular-nums">{formatUSD(w.paid_total)}</div></div>
        </div>

        {mode === "reject" && (
          <div className="space-y-2 rounded-lg border p-3">
            <Label>Motif du rejet (visible par l'auteur) *</Label>
            <Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} maxLength={4000} />
            <div className="flex justify-end gap-2"><Button variant="ghost" onClick={() => setMode(null)}>Annuler</Button>
              <Button className="bg-destructive hover:bg-destructive/90" disabled={!note.trim() || setStatus.isPending} onClick={() => change("rejected")}>Rejeter la demande</Button></div>
          </div>
        )}
        {mode === "pay" && (
          <div className="space-y-3 rounded-lg border p-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5"><Label>Moyen utilisé *</Label><Input value={pay.method} onChange={(e) => setPay({ ...pay, method: e.target.value })} maxLength={60} /></div>
              <div className="space-y-1.5"><Label>Date du paiement *</Label><Input type="date" value={pay.paidAt} max={new Date().toISOString().slice(0, 10)} onChange={(e) => setPay({ ...pay, paidAt: e.target.value })} /></div>
              <div className="space-y-1.5 sm:col-span-2"><Label>Référence de la transaction *</Label><Input value={pay.reference} onChange={(e) => setPay({ ...pay, reference: e.target.value })} maxLength={200} placeholder="Ex. code de confirmation M-Pesa" /></div>
              <div className="space-y-1.5 sm:col-span-2"><Label>Observation</Label><Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={4000} /></div>
            </div>
            <label className="flex items-start gap-2 text-sm cursor-pointer">
              <Checkbox checked={pay.confirmed} onCheckedChange={(v) => setPay({ ...pay, confirmed: v === true })} className="mt-0.5" />
              <span>Je confirme que le paiement de {formatUSD(w.amount)} a réellement été effectué.</span>
            </label>
            <div className="flex justify-end gap-2"><Button variant="ghost" onClick={() => setMode(null)}>Annuler</Button>
              <Button disabled={!pay.confirmed || pay.reference.trim().length < 3 || !pay.method.trim() || record.isPending} onClick={savePayment}>
                {record.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Enregistrer le paiement</Button></div>
          </div>
        )}
        {!mode && ["pending", "processing", "approved"].includes(w.status) && (
          <DialogFooter className="flex-col sm:flex-row gap-2 sm:justify-start sm:flex-wrap">
            {w.status === "pending" && <Button variant="outline" disabled={setStatus.isPending} onClick={() => change("processing")}>Passer en traitement</Button>}
            {w.status !== "approved" && <Button disabled={setStatus.isPending} onClick={() => change("approved")} className="gap-1.5"><Check className="h-4 w-4" />Approuver</Button>}
            {w.status === "approved" && <Button onClick={() => setMode("pay")} className="gap-1.5"><Banknote className="h-4 w-4" />Enregistrer le paiement effectué</Button>}
            <Button variant="outline" onClick={() => { setNote(""); setMode("reject"); }} className="gap-1.5"><X className="h-4 w-4" />Rejeter</Button>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
}

/* =============================================================================== Contrat */

function ContractTab() {
  const { data = [], isLoading } = useAdminContracts();
  const activate = useAdminActivateContract();
  const saveDraft = useAdminSaveContractDraft();
  const [viewId, setViewId] = useState<string | null>(null);
  const [edit, setEdit] = useState<{ id?: string; version: string; title: string; body: string; exclusivity_months: string } | null>(null);
  const [confirm, setConfirm] = useState<AuthorContract | null>(null);
  const active = data.find((c) => c.status === "active");
  const viewing = useMemo(() => data.find((c) => c.id === viewId) ?? active ?? data[0], [data, viewId, active]);

  const startNew = () => {
    const base = viewing;
    setEdit({ version: "", title: base?.title ?? "", body: base?.body ?? "", exclusivity_months: String(base?.exclusivity_months ?? 24) });
  };

  const runSave = async () => {
    if (!edit) return;
    try {
      await saveDraft.mutateAsync({ id: edit.id, version: edit.version.trim(), title: edit.title.trim(), body: edit.body, exclusivity_months: Number(edit.exclusivity_months) || 24 });
      toast.success("Projet de contrat enregistré");
      setEdit(null);
    } catch (e) { toast.error(authorErrorMessage(e)); }
  };

  const runActivate = async () => {
    if (!confirm) return;
    try {
      await activate.mutateAsync(confirm);
      toast.success(`Contrat ${confirm.version} en vigueur`);
    } catch (e) { toast.error(authorErrorMessage(e)); }
    setConfirm(null);
  };

  if (isLoading) return <div className="py-10 flex justify-center"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>;

  if (edit) {
    return (
      <div className="space-y-4 max-w-3xl">
        <div className="grid gap-3 sm:grid-cols-[120px_1fr_160px]">
          <div className="space-y-1.5"><Label>Version *</Label><Input value={edit.version} onChange={(e) => setEdit({ ...edit, version: e.target.value })} placeholder="1.1" maxLength={40} /></div>
          <div className="space-y-1.5"><Label>Titre *</Label><Input value={edit.title} onChange={(e) => setEdit({ ...edit, title: e.target.value })} /></div>
          <div className="space-y-1.5"><Label>Exclusivité (mois)</Label><Input type="number" min={1} max={120} value={edit.exclusivity_months} onChange={(e) => setEdit({ ...edit, exclusivity_months: e.target.value })} /></div>
        </div>
        <div className="space-y-1.5"><Label>Texte du contrat *</Label><Textarea rows={22} value={edit.body} onChange={(e) => setEdit({ ...edit, body: e.target.value })} className="font-mono text-xs" /></div>
        <div className="flex gap-2"><Button onClick={runSave} disabled={saveDraft.isPending || !edit.version.trim() || !edit.title.trim() || edit.body.length < 100}>Enregistrer le projet</Button><Button variant="ghost" onClick={() => setEdit(null)}>Annuler</Button></div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {!active && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-4 text-sm">
          <strong>Aucun contrat en vigueur.</strong> Les auteurs peuvent préparer leurs ouvrages, mais pas les soumettre.
          Faites relire le projet par un juriste avant de l'activer : une version activée ne peut plus être modifiée.
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {data.map((c) => (
          <Button key={c.id} size="sm" variant={viewing?.id === c.id ? "default" : "outline"} onClick={() => setViewId(c.id)}>
            v{c.version} · {c.status === "active" ? "en vigueur" : c.status === "draft" ? "projet" : "archivé"}
          </Button>
        ))}
        <Button size="sm" variant="ghost" onClick={startNew}>Nouvelle version</Button>
      </div>
      {viewing && (
        <div className="space-y-3">
          <div className="text-sm text-muted-foreground">
            {viewing.title} · exclusivité {viewing.exclusivity_months} mois · part auteurs {Math.round(Number(viewing.author_share_rate) * 100)} %
            {viewing.activated_at && ` · en vigueur depuis le ${fmt(viewing.activated_at)}`}
          </div>
          <ScrollArea className="h-[55vh] rounded-lg border bg-muted/30 p-4"><div className="whitespace-pre-line text-sm leading-relaxed">{viewing.body}</div></ScrollArea>
          {viewing.status === "draft" && (
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={() => setEdit({ id: viewing.id, version: viewing.version, title: viewing.title, body: viewing.body, exclusivity_months: String(viewing.exclusivity_months) })}>Modifier le projet</Button>
              <Button onClick={() => setConfirm(viewing)}>Mettre en vigueur</Button>
            </div>
          )}
        </div>
      )}
      <AlertDialog open={!!confirm} onOpenChange={(o) => !o && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Mettre en vigueur la version {confirm?.version} ?</AlertDialogTitle>
            <AlertDialogDescription>
              Les auteurs devront accepter ce texte pour soumettre leurs ouvrages. Il ne pourra plus être modifié
              (une correction demandera une nouvelle version). {active && `La version ${active.version} sera archivée.`}
              Confirmez que le texte a été validé juridiquement.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter><AlertDialogCancel>Annuler</AlertDialogCancel><AlertDialogAction onClick={runActivate}>Mettre en vigueur</AlertDialogAction></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/* =============================================================================== Réglages */

function SettingsTab() {
  const { data: rawSettings, isLoading } = useAdminAuthorSettings();
  const data = useMemo(() => rawSettings ?? [], [rawSettings]);
  const save = useAdminSaveAuthorSetting();
  const [values, setValues] = useState<Record<string, string>>({});
  useEffect(() => { if (rawSettings) setValues(Object.fromEntries(rawSettings.map((s) => [s.key, s.value]))); }, [rawSettings]);

  const commit = async (key: string, value: string) => {
    try { await save.mutateAsync({ key, value }); toast.success("Réglage enregistré"); }
    catch (e) { toast.error(authorErrorMessage(e)); }
  };

  if (isLoading) return <div className="py-10 flex justify-center"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>;
  const boolKeys = new Set(["author_program_open", "reading_count_premium_only", "author_auto_approve"]);

  return (
    <div className="space-y-3 max-w-3xl">
      {data.map((s) => (
        <div key={s.key} className="rounded-xl border bg-card p-4 flex flex-col sm:flex-row sm:items-center gap-3 justify-between">
          <div className="min-w-0">
            <div className="text-sm font-medium">{s.label}</div>
            <div className="text-xs text-muted-foreground font-mono">{s.key}</div>
          </div>
          {boolKeys.has(s.key) ? (
            <Switch checked={values[s.key] === "true"} disabled={save.isPending}
              onCheckedChange={(v) => { setValues((x) => ({ ...x, [s.key]: String(v) })); commit(s.key, String(v)); }} />
          ) : (
            <div className="flex gap-2 shrink-0">
              <Input className="w-28" inputMode="decimal" value={values[s.key] ?? ""} onChange={(e) => setValues((x) => ({ ...x, [s.key]: e.target.value }))} />
              <Button size="sm" variant="outline" disabled={save.isPending || values[s.key] === s.value || !/^\d+(\.\d+)?$/.test(values[s.key] ?? "")}
                onClick={() => commit(s.key, values[s.key])}>OK</Button>
            </div>
          )}
        </div>
      ))}
      <p className="text-xs text-muted-foreground">
        Les taux s'écrivent en décimal (0.40 = 40 %). Les changements s'appliquent aux prochains calculs ; les mois déjà clôturés ne changent jamais.
      </p>
    </div>
  );
}
