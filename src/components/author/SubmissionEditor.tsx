import { useEffect, useState } from "react";
import { ArrowLeft, Bot, CheckCircle2, FileText, ImagePlus, Loader2, ScrollText, Send, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";
import { SubmissionPdfDialog } from "@/components/publications/SubmissionPdfDialog";
import {
  authorErrorMessage, MAX_COVER_BYTES, MAX_PDF_BYTES, SUBMISSION_STATUS, signedSubmissionUrl,
  uploadSubmissionFile, useActiveContract, useSaveSubmission, useSubmitWork,
  type AuthorProfile, type AuthorSubmission, type SubmissionStatus,
} from "@/hooks/useAuthorSpace";
import { cn } from "@/lib/utils";
import { compressImage } from "@/lib/compress-image";
import { SubmissionReviewReport } from "@/components/author/SubmissionReviewReport";
import { useLatestSubmissionReview, useRunSubmissionReview } from "@/hooks/useSubmissionReview";

const LANGUAGES = [
  { value: "fr", label: "Français" }, { value: "en", label: "Anglais" }, { value: "ln", label: "Lingala" },
  { value: "sw", label: "Swahili" }, { value: "kg", label: "Kikongo" }, { value: "lua", label: "Tshiluba" },
  { value: "autre", label: "Autre" },
];
const GENRES = [
  "Roman", "Nouvelles", "Poésie", "Théâtre", "Essai", "Biographie", "Développement personnel", "Spiritualité / Religion",
  "Droit", "Économie / Gestion", "Sciences politiques", "Sciences sociales", "Histoire", "Philosophie", "Éducation",
  "Médecine / Santé", "Sciences et techniques", "Informatique", "Agronomie", "Langues", "Jeunesse",
];

interface Props {
  profile: AuthorProfile;
  submission?: AuthorSubmission | null;
  onClose: () => void;
}

export function SubmissionEditor({ profile, submission: initial, onClose }: Props) {
  const { user } = useAuth();
  const save = useSaveSubmission();
  const submitWork = useSubmitWork();
  const { data: contract, isLoading: contractLoading } = useActiveContract();
  const runReview = useRunSubmissionReview();

  const [sub, setSub] = useState<AuthorSubmission | null>(initial ?? null);
  const [form, setForm] = useState({
    title: initial?.title ?? "",
    subtitle: initial?.subtitle ?? "",
    author_name: initial?.author_name ?? profile.pen_name,
    author_bio: initial?.author_bio ?? profile.biography ?? "",
    summary: initial?.summary ?? "",
    category: (initial?.category ?? "livre") as "livre" | "article",
    genre: initial?.genre ?? "",
    language: initial?.language ?? "fr",
    page_count: initial?.page_count ? String(initial.page_count) : "",
    keywords: (initial?.keywords ?? []).join(", "),
  });
  const [uploading, setUploading] = useState<"pdf" | "cover" | null>(null);
  const [pdfOpen, setPdfOpen] = useState(false);
  const [coverPreview, setCoverPreview] = useState<string>("");
  const [accepted, setAccepted] = useState(false);
  const [doneRef, setDoneRef] = useState<string | null>(null);
  const { data: review } = useLatestSubmissionReview(sub?.id);

  // Aperçu de la couverture déjà envoyée (lien privé temporaire).
  useEffect(() => {
    let alive = true;
    if (sub?.cover_path && !coverPreview) {
      signedSubmissionUrl(sub.cover_path, 3600).then((u) => alive && setCoverPreview(u)).catch(() => undefined);
    }
    return () => { alive = false; };
  }, [sub?.cover_path, coverPreview]);

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  const pages = Number.parseInt(form.page_count, 10);
  const infoValid = form.title.trim().length > 0 && form.author_name.trim().length >= 2;
  const summaryLength = form.summary.trim().length;
  // Ce qui manque encore pour pouvoir soumettre (affiché en clair à l'auteur).
  const missing: string[] = [];
  if (!sub) missing.push("Créez d'abord le brouillon (bouton « Créer le brouillon » de l'étape 1)");
  if (form.title.trim().length === 0) missing.push("Le titre");
  if (form.author_name.trim().length < 2) missing.push("Le nom de l'auteur (2 caractères au moins)");
  if (form.genre.trim().length === 0) missing.push("La catégorie scientifique ou littéraire");
  if (!(Number.isFinite(pages) && pages > 0)) missing.push("Le nombre de pages");
  if (summaryLength < 50) missing.push(`Le résumé : ${summaryLength} caractère${summaryLength > 1 ? "s" : ""} sur 50 au minimum`);
  if (sub && !sub.pdf_path) missing.push("Le fichier PDF de l'ouvrage (étape 2)");
  if (sub && !sub.cover_path) missing.push("La couverture (étape 2)");
  const readyToSubmit = missing.length === 0;

  const payload = () => ({
    title: form.title.trim(),
    subtitle: form.subtitle.trim() || null,
    author_name: form.author_name.trim(),
    author_bio: form.author_bio.trim() || null,
    summary: form.summary.trim() || null,
    category: form.category,
    genre: form.genre.trim() || null,
    language: form.language,
    page_count: Number.isFinite(pages) && pages > 0 ? pages : null,
    keywords: form.keywords.split(",").map((k) => k.trim()).filter(Boolean).slice(0, 30),
  });

  const saveDraft = async (silent = false) => {
    if (!infoValid) {
      toast.error("Indiquez au moins le titre et le nom de l'auteur.");
      return null;
    }
    try {
      const saved = await save.mutateAsync({ id: sub?.id, authorProfileId: profile.id, ...payload() });
      setSub(saved);
      if (!silent) toast.success(sub ? "Modifications enregistrées" : `Brouillon créé (${saved.reference})`);
      return saved;
    } catch (err) {
      toast.error(authorErrorMessage(err));
      return null;
    }
  };

  const handleFile = (kind: "pdf" | "cover") => async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !user) return;
    if (kind === "pdf" && (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf"))) {
      toast.error("Le manuscrit doit être un fichier PDF."); return;
    }
    if (kind === "pdf" && file.size > MAX_PDF_BYTES) { toast.error("PDF trop lourd : 50 Mo maximum."); return; }
    if (kind === "cover" && !/^image\/(jpeg|png|webp)$/.test(file.type)) { toast.error("Couverture : JPG, PNG ou WebP."); return; }

    setUploading(kind);
    try {
      // Couverture allégée automatiquement (format du site : 800 × 1200 au plus), comme dans l'admin :
      // une image de plusieurs Mo s'afficherait très lentement sur les téléphones.
      let upload = file;
      if (kind === "cover") {
        try {
          const light = await compressImage(file, { maxWidth: 800, maxHeight: 1200, quality: 0.8 });
          if (light.size < file.size) upload = light;
        } catch {
          // image non décodable par ce navigateur : on garde l'original
        }
        if (upload.size > MAX_COVER_BYTES) { toast.error("Couverture trop lourde : 5 Mo maximum."); return; }
      }
      const current = sub ?? (await saveDraft(true));
      if (!current) return;
      const path = await uploadSubmissionFile(user.id, current.id, kind === "pdf" ? "manuscrit" : "couverture", upload);
      const saved = await save.mutateAsync({
        id: current.id, authorProfileId: profile.id, ...payload(),
        ...(kind === "pdf" ? { pdf_path: path } : { cover_path: path }),
      });
      setSub(saved);
      if (kind === "cover") setCoverPreview(URL.createObjectURL(upload));
      toast.success(kind === "pdf" ? "Manuscrit envoyé" : "Couverture envoyée");
    } catch (err) {
      toast.error(authorErrorMessage(err));
    } finally {
      setUploading(null);
    }
  };

  const handleSubmit = async () => {
    if (!sub || !contract || !accepted || !readyToSubmit) return;
    try {
      const saved = await saveDraft(true);
      if (!saved) return;
      const reference = await submitWork.mutateAsync({ submissionId: saved.id, contractId: contract.id });
      setDoneRef(reference);
      // Vérification automatique du dossier envoyé (rapport visible par l'équipe KMG) ; sans effet sur l'envoi.
      runReview.mutate({ submissionId: saved.id, trigger: "submit" });
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      toast.error(authorErrorMessage(err));
    }
  };

  if (doneRef) {
    return (
      <Card className="shadow-elegant">
        <CardContent className="py-10 text-center space-y-4">
          <CheckCircle2 className="mx-auto h-14 w-14 text-emerald-600" />
          <h2 className="font-serif text-2xl font-bold">Ouvrage soumis</h2>
          <p className="text-muted-foreground">Merci ! Votre ouvrage a bien été transmis à l'équipe KMG.</p>
          <p className="text-lg">Numéro de référence : <strong className="font-mono">{doneRef}</strong></p>
          <p className="text-sm text-muted-foreground">Vous serez notifié à chaque étape de la vérification.</p>
          <Button onClick={onClose}>Retour à mes ouvrages</Button>
        </CardContent>
      </Card>
    );
  }

  const status = (sub?.status ?? "draft") as SubmissionStatus;
  const busy = save.isPending || !!uploading || submitWork.isPending;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="ghost" size="sm" onClick={onClose} className="gap-1.5 -ml-2">
          <ArrowLeft className="h-4 w-4" /> Mes ouvrages
        </Button>
        {sub && (
          <span className="text-sm text-muted-foreground">
            Référence <span className="font-mono">{sub.reference}</span> · {SUBMISSION_STATUS[status].label}
            {sub.version > 1 && ` · version ${sub.version}`}
          </span>
        )}
      </div>

      {status === "changes_requested" && sub?.admin_note && (
        <div className="rounded-xl border border-orange-500/30 bg-orange-500/5 p-4 text-sm">
          <p className="font-semibold text-orange-700 dark:text-orange-300 mb-1">Corrections demandées par l'équipe KMG</p>
          <p className="whitespace-pre-line">{sub.admin_note}</p>
        </div>
      )}

      {/* 1. Informations */}
      <Card>
        <CardHeader>
          <CardTitle className="font-serif text-xl">1. Informations sur l'ouvrage</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="title">Titre *</Label>
              <Input id="title" value={form.title} onChange={set("title")} maxLength={300} />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="subtitle">Sous-titre <span className="text-muted-foreground text-xs">(facultatif)</span></Label>
              <Input id="subtitle" value={form.subtitle} onChange={set("subtitle")} maxLength={300} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="author_name">Nom de l'auteur *</Label>
              <Input id="author_name" value={form.author_name} onChange={set("author_name")} maxLength={300} />
            </div>
            <div className="space-y-1.5">
              <Label>Type d'ouvrage *</Label>
              <Select value={form.category} onValueChange={(v) => setForm((f) => ({ ...f, category: v as "livre" | "article" }))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="livre">Livre</SelectItem>
                  <SelectItem value="article">Article</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="genre">Catégorie scientifique ou littéraire *</Label>
              <Input id="genre" list="kmg-genres" value={form.genre} onChange={set("genre")} maxLength={120} placeholder="Ex. Roman, Droit, Économie…" />
              <datalist id="kmg-genres">{GENRES.map((g) => <option key={g} value={g} />)}</datalist>
            </div>
            <div className="space-y-1.5">
              <Label>Langue de publication *</Label>
              <Select value={form.language} onValueChange={(v) => setForm((f) => ({ ...f, language: v }))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>{LANGUAGES.map((l) => <SelectItem key={l.value} value={l.value}>{l.label}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="page_count">Nombre de pages *</Label>
              <Input id="page_count" type="number" inputMode="numeric" min={1} max={20000} value={form.page_count} onChange={set("page_count")} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="keywords">Mots-clés <span className="text-muted-foreground text-xs">(séparés par des virgules)</span></Label>
              <Input id="keywords" value={form.keywords} onChange={set("keywords")} maxLength={600} placeholder="leadership, Afrique, entrepreneuriat" />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="summary">Résumé ou présentation du livre *</Label>
            <Textarea id="summary" rows={6} value={form.summary} onChange={set("summary")} maxLength={20000} />
            <p className={cn("text-xs", summaryLength < 50 ? "text-destructive font-medium" : "text-muted-foreground")}>
              {summaryLength < 50 ? `${summaryLength} / 50 caractères minimum` : `${form.summary.length} caractères`}
            </p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="author_bio">Biographie de l'auteur</Label>
            <Textarea id="author_bio" rows={4} value={form.author_bio} onChange={set("author_bio")} maxLength={10000} />
          </div>
          <Button variant="outline" onClick={() => saveDraft()} disabled={busy || !infoValid}>
            {save.isPending && !uploading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            {sub ? "Enregistrer les modifications" : "Créer le brouillon"}
          </Button>
        </CardContent>
      </Card>

      {/* 2. Fichiers */}
      <Card className={cn(!sub && "opacity-60")}>
        <CardHeader>
          <CardTitle className="font-serif text-xl">2. Fichiers</CardTitle>
          <CardDescription>Stockés dans un espace privé : seuls vous et l'équipe KMG y avez accès.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <FileBox
            icon={sub?.pdf_path ? FileText : Upload}
            done={!!sub?.pdf_path}
            title="Fichier PDF complet *"
            hint="PDF, 50 Mo maximum"
            doneLabel="Manuscrit envoyé"
            loading={uploading === "pdf"}
            accept="application/pdf,.pdf"
            disabled={busy || !infoValid}
            onChange={handleFile("pdf")}
            onView={sub?.pdf_path ? () => setPdfOpen(true) : undefined}
          />
          {sub?.pdf_path && (
            <SubmissionPdfDialog open={pdfOpen} onOpenChange={setPdfOpen} title={sub.title || "Manuscrit"}
              getUrl={() => signedSubmissionUrl(sub.pdf_path!, 3600)} />
          )}
          <FileBox
            icon={ImagePlus}
            done={!!sub?.cover_path}
            title="Couverture *"
            hint="JPG, PNG ou WebP, 5 Mo maximum"
            doneLabel="Couverture envoyée"
            loading={uploading === "cover"}
            accept="image/jpeg,image/png,image/webp"
            disabled={busy || !infoValid}
            onChange={handleFile("cover")}
            preview={coverPreview}
          />
        </CardContent>
      </Card>

      {/* 3. Vérification automatique */}
      <Card className={cn(!sub && "opacity-60")}>
        <CardHeader>
          <CardTitle className="font-serif text-xl flex items-center gap-2"><Bot className="h-5 w-5" /> 3. Vérification automatique</CardTitle>
          <CardDescription>
            Avant d'envoyer, faites vérifier votre ouvrage par le robot de KMG : il vous dit tout de suite ce qu'il faut corriger.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <SubmissionReviewReport
            review={review}
            currentPdfPath={sub?.pdf_path}
            running={runReview.isPending}
            runDisabled={!sub?.pdf_path || !sub?.cover_path || busy || !["draft", "changes_requested"].includes(status)}
            onRun={async () => {
              if (!sub) return;
              const saved = await saveDraft(true);
              if (!saved) return;
              try {
                await runReview.mutateAsync({ submissionId: saved.id, trigger: "author" });
              } catch (err) {
                toast.error(authorErrorMessage(err));
              }
            }}
          />
          {sub && (!sub.pdf_path || !sub.cover_path) && (
            <p className="mt-2 text-xs text-muted-foreground">Envoyez d'abord le PDF et la couverture (étape 2).</p>
          )}
        </CardContent>
      </Card>

      {/* 4. Contrat et envoi */}
      <Card className={cn(!sub && "opacity-60")}>
        <CardHeader>
          <CardTitle className="font-serif text-xl flex items-center gap-2"><ScrollText className="h-5 w-5" /> 4. Contrat et envoi</CardTitle>
          <CardDescription>
            Vous restez l'auteur et le titulaire de vos droits : le contrat accorde à KMG une licence exclusive de
            distribution numérique, rémunérée selon les pages lues.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {contractLoading ? (
            <div className="text-sm text-muted-foreground">Chargement du contrat…</div>
          ) : !contract ? (
            <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-4 text-sm">
              Le contrat de distribution est en cours de finalisation. Vous pouvez préparer votre ouvrage ; l'envoi sera
              possible dès sa mise en service.
            </div>
          ) : (
            <>
              <div className="text-sm font-medium">{contract.title} — version {contract.version}</div>
              <ScrollArea className="h-72 rounded-lg border bg-muted/30 p-4">
                <div className="whitespace-pre-line text-sm leading-relaxed">{contract.body}</div>
              </ScrollArea>
              <label className="flex items-start gap-3 text-sm cursor-pointer">
                <Checkbox checked={accepted} onCheckedChange={(v) => setAccepted(v === true)} disabled={!sub} className="mt-0.5" />
                <span>
                  J'ai lu et j'accepte le contrat de licence exclusive de distribution numérique (version {contract.version}).
                  Je certifie être l'auteur de cet ouvrage et titulaire des droits.
                </span>
              </label>
              {(!readyToSubmit || !accepted) && (
                <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm" role="status">
                  <p className="font-medium text-destructive mb-1">Pour activer le bouton, il manque :</p>
                  <ul className="list-disc pl-5 space-y-0.5 text-destructive">
                    {missing.map((m) => <li key={m}>{m}</li>)}
                    {!accepted && <li>Cocher la case « J'ai lu et j'accepte le contrat » ci-dessus</li>}
                  </ul>
                </div>
              )}
              <Button onClick={handleSubmit} disabled={!accepted || !readyToSubmit || busy} className="w-full sm:w-auto gap-2">
                {submitWork.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                {status === "changes_requested" ? "Envoyer la nouvelle version" : "Soumettre l'ouvrage"}
              </Button>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function FileBox(props: {
  icon: typeof Upload; done: boolean; title: string; hint: string; doneLabel: string; loading: boolean;
  accept: string; disabled: boolean; onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onView?: () => void; preview?: string;
}) {
  const Icon = props.icon;
  return (
    <div className={cn(
      "rounded-lg border-2 border-dashed p-5 text-center space-y-2",
      props.done ? "border-emerald-500/50 bg-emerald-500/5" : "border-border",
    )}>
      <Label className="block">{props.title}</Label>
      {props.preview ? (
        <img src={props.preview} alt="Aperçu de la couverture" className="mx-auto max-h-40 rounded border object-contain" />
      ) : (
        <Icon className={cn("mx-auto h-8 w-8", props.done ? "text-emerald-600" : "text-muted-foreground/50")} />
      )}
      {props.done && <div className="text-sm font-medium text-emerald-700 dark:text-emerald-400 flex items-center justify-center gap-1"><CheckCircle2 className="h-4 w-4" />{props.doneLabel}</div>}
      <div className="flex flex-wrap justify-center gap-3 text-sm">
        <label className={cn("cursor-pointer text-primary font-medium hover:underline", props.disabled && "pointer-events-none opacity-50")}>
          {props.loading ? "Envoi en cours…" : props.done ? "Remplacer" : "Choisir un fichier"}
          <input type="file" accept={props.accept} className="hidden" onChange={props.onChange} disabled={props.disabled} />
        </label>
        {props.onView && <button type="button" className="text-muted-foreground hover:text-foreground underline" onClick={props.onView}>Voir</button>}
      </div>
      <p className="text-xs text-muted-foreground">{props.hint}</p>
    </div>
  );
}
