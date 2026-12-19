// Espace Auteur : profil d'auteur, contrat, ouvrages soumis (côté auteur et côté administration).
// Toutes les règles (statuts, droits, contrat, fichiers) sont vérifiées par la base : ces fonctions
// ne font qu'appeler Supabase et rafraîchir l'affichage.
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import type { Database } from "@/integrations/supabase/types";

type Tables = Database["public"]["Tables"];
export type AuthorProfile = Tables["author_profiles"]["Row"];
export type AuthorSubmission = Tables["author_submissions"]["Row"];
export type AuthorSubmissionEvent = Tables["author_submission_events"]["Row"];
export type AuthorContract = Tables["author_contracts"]["Row"];
export type SubmissionStatus =
  | "draft" | "submitted" | "under_review" | "changes_requested" | "approved" | "published" | "rejected";

export const SUBMISSION_STATUS: Record<SubmissionStatus, { label: string; className: string; hint: string }> = {
  draft: { label: "Brouillon", className: "bg-muted text-muted-foreground", hint: "Complétez l'ouvrage puis soumettez-le." },
  submitted: { label: "Soumis", className: "bg-blue-500/10 text-blue-700 dark:text-blue-300", hint: "Reçu par l'équipe KMG, en attente de vérification." },
  under_review: { label: "En cours de vérification", className: "bg-amber-500/10 text-amber-700 dark:text-amber-300", hint: "L'équipe KMG examine votre ouvrage." },
  changes_requested: { label: "Corrections demandées", className: "bg-orange-500/10 text-orange-700 dark:text-orange-300", hint: "Lisez les observations, corrigez puis renvoyez." },
  approved: { label: "Approuvé", className: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300", hint: "Validé : il sera publié prochainement." },
  published: { label: "Publié", className: "bg-primary/15 text-primary", hint: "Disponible dans le catalogue KMG." },
  rejected: { label: "Refusé", className: "bg-destructive/10 text-destructive", hint: "Voir le motif du refus." },
};

export const AUTHOR_STATUS: Record<string, { label: string; className: string }> = {
  pending: { label: "En attente de validation", className: "bg-amber-500/10 text-amber-700 dark:text-amber-300" },
  approved: { label: "Auteur validé", className: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" },
  suspended: { label: "Suspendu", className: "bg-destructive/10 text-destructive" },
  rejected: { label: "Demande refusée", className: "bg-destructive/10 text-destructive" },
};

export const EDITABLE_STATUSES: SubmissionStatus[] = ["draft", "changes_requested"];
export const AUTHOR_BUCKET = "author-submissions";
export const MAX_PDF_BYTES = 50 * 1024 * 1024; // limite du stockage (formule gratuite Supabase)
export const MAX_COVER_BYTES = 5 * 1024 * 1024;

/** Message lisible pour une erreur renvoyée par Supabase (les règles de la base sont en français). */
export function authorErrorMessage(err: unknown): string {
  const msg = (err as { message?: string })?.message ?? "";
  if (!msg) return "Une erreur est survenue. Réessayez.";
  if (/permission denied|row-level security/i.test(msg)) return "Action non autorisée.";
  if (/Failed to fetch|NetworkError|network/i.test(msg)) return "Connexion impossible. Vérifiez votre réseau.";
  return msg;
}

export type ProgramSettings = {
  royalty_author_share?: string;
  reading_min_visible_seconds?: string;
  reading_activity_window_seconds?: string;
  withdrawal_min_amount?: string;
  withdrawal_payout_days?: string;
  author_program_open?: string;
};

export function useAuthorProgramSettings() {
  return useQuery({
    queryKey: ["author-program-settings"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("author_program_settings");
      if (error) throw error;
      return (data ?? {}) as ProgramSettings;
    },
    staleTime: 60_000,
  });
}

export function useMyAuthorProfile() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["my-author-profile", user?.id],
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await supabase.from("author_profiles").select("*").eq("user_id", user!.id).maybeSingle();
      if (error) throw error;
      return data as AuthorProfile | null;
    },
  });
}

export function useActiveContract() {
  return useQuery({
    queryKey: ["author-contract-active"],
    queryFn: async () => {
      const { data, error } = await supabase.from("author_contracts").select("*").eq("status", "active").maybeSingle();
      if (error) throw error;
      return data as AuthorContract | null;
    },
    staleTime: 60_000,
  });
}

export type AuthorProfileInput = {
  pen_name: string;
  legal_name?: string | null;
  biography?: string | null;
  phone?: string | null;
  country?: string | null;
  city?: string | null;
};

export function useSaveAuthorProfile() {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...input }: AuthorProfileInput & { id?: string }) => {
      if (!user) throw new Error("Connectez-vous d'abord.");
      if (id) {
        const { error } = await supabase.from("author_profiles").update(input).eq("id", id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("author_profiles").insert({ ...input, user_id: user.id });
        if (error) throw error;
      }
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["my-author-profile"] }),
  });
}

export function useMyAuthorSubmissions() {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["my-author-submissions", user?.id],
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("author_submissions")
        .select("*")
        .eq("user_id", user!.id)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as AuthorSubmission[];
    },
  });
}

export function useSubmissionEvents(submissionId: string | null | undefined) {
  return useQuery({
    queryKey: ["author-submission-events", submissionId],
    enabled: !!submissionId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("author_submission_events")
        .select("*")
        .eq("submission_id", submissionId!)
        .order("created_at", { ascending: true });
      if (error) throw error;
      return (data ?? []) as AuthorSubmissionEvent[];
    },
  });
}

export type SubmissionInput = {
  title: string;
  subtitle?: string | null;
  author_name: string;
  author_bio?: string | null;
  summary?: string | null;
  category: Database["public"]["Enums"]["content_category"];
  genre?: string | null;
  language: string;
  page_count?: number | null;
  keywords: string[];
  pdf_path?: string | null;
  cover_path?: string | null;
};

export function useSaveSubmission() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, authorProfileId, ...input }: SubmissionInput & { id?: string; authorProfileId: string }) => {
      if (id) {
        const { data, error } = await supabase.from("author_submissions").update(input).eq("id", id).select("*").single();
        if (error) throw error;
        return data as AuthorSubmission;
      }
      const { data, error } = await supabase
        .from("author_submissions")
        // La référence (AUT-AAAA-NNNNN) est attribuée par la base ; la valeur envoyée est ignorée.
        .insert({ ...input, author_profile_id: authorProfileId, reference: "" })
        .select("*")
        .single();
      if (error) throw error;
      return data as AuthorSubmission;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["my-author-submissions"] }),
  });
}

export function useDeleteDraft() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (sub: AuthorSubmission) => {
      const { error, count } = await supabase.from("author_submissions").delete({ count: "exact" }).eq("id", sub.id);
      if (error) throw error;
      if (!count) throw new Error("Seul un brouillon jamais soumis peut être supprimé.");
      const paths = [sub.pdf_path, sub.cover_path].filter(Boolean) as string[];
      if (paths.length) await supabase.storage.from(AUTHOR_BUCKET).remove(paths);
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["my-author-submissions"] }),
  });
}

/** Envoie un fichier dans le dossier privé de l'auteur : <user>/<ouvrage>/<nom>. Renvoie le chemin. */
export async function uploadSubmissionFile(userId: string, submissionId: string, kind: "manuscrit" | "couverture", file: File) {
  const ext = (file.name.split(".").pop() || (kind === "manuscrit" ? "pdf" : "jpg")).toLowerCase().replace(/[^a-z0-9]/g, "");
  const path = `${userId}/${submissionId}/${kind}-${Date.now()}.${ext}`;
  const { error } = await supabase.storage.from(AUTHOR_BUCKET).upload(path, file, {
    contentType: file.type || (kind === "manuscrit" ? "application/pdf" : "image/jpeg"),
    upsert: false,
  });
  if (error) throw error;
  return path;
}

export async function signedSubmissionUrl(path: string, seconds = 600) {
  const { data, error } = await supabase.storage.from(AUTHOR_BUCKET).createSignedUrl(path, seconds);
  if (error || !data) throw error ?? new Error("Lien indisponible");
  return data.signedUrl;
}

/** Ouvre un fichier privé dans un nouvel onglet (fenêtre ouverte tout de suite : pas de blocage des fenêtres). */
export async function openSubmissionFile(path: string) {
  const win = window.open("", "_blank");
  try {
    const url = await signedSubmissionUrl(path);
    if (win) win.location.href = url;
    else window.location.href = url;
  } catch (err) {
    win?.close();
    throw err;
  }
}

export function useSubmitWork() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ submissionId, contractId }: { submissionId: string; contractId: string }) => {
      const { data, error } = await supabase.rpc("author_submit", { _submission_id: submissionId, _contract_id: contractId });
      if (error) throw error;
      return data as string; // numéro de référence
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["my-author-submissions"] }),
  });
}

/* ------------------------------------------------------------------ administration */

export type AdminAuthorRow = Database["public"]["Functions"]["admin_author_overview"]["Returns"][number];

export function useAdminAuthors() {
  return useQuery({
    queryKey: ["admin-author-overview"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("admin_author_overview");
      if (error) throw error;
      return (data ?? []) as AdminAuthorRow[];
    },
  });
}

export function useAdminSetAuthorStatus() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, status, note }: { id: string; status: "approved" | "suspended" | "rejected"; note?: string }) => {
      const { error } = await supabase.from("author_profiles").update({ status, admin_note: note?.trim() || null }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin-author-overview"] }),
  });
}

export type AdminSubmissionRow = AuthorSubmission & { author_profiles: { pen_name: string } | null };

export function useAdminAuthorSubmissions() {
  return useQuery({
    queryKey: ["admin-author-submissions"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("author_submissions")
        .select("*, author_profiles(pen_name)")
        .neq("status", "draft")
        .order("submitted_at", { ascending: false, nullsFirst: false });
      if (error) throw error;
      return (data ?? []) as AdminSubmissionRow[];
    },
  });
}

export function useAdminReviewSubmission() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, status, note }: { id: string; status: "under_review" | "changes_requested" | "approved" | "rejected"; note?: string }) => {
      const patch: Tables["author_submissions"]["Update"] = { status };
      if (status === "changes_requested") patch.admin_note = note?.trim() || null;
      if (status === "rejected") patch.rejection_reason = note?.trim() || null;
      if (status === "approved" && note?.trim()) patch.admin_note = note.trim();
      const { data, error } = await supabase.from("author_submissions").update(patch).eq("id", id).select("id");
      if (error) throw error;
      if (!data?.length) throw new Error("Ouvrage introuvable ou déjà traité.");
    },
    onSuccess: (_d, v) => {
      qc.invalidateQueries({ queryKey: ["author-submission-events", v.id] });
      qc.invalidateQueries({ queryKey: ["admin-author-submissions"] });
      qc.invalidateQueries({ queryKey: ["admin-author-overview"] });
    },
  });
}

/* ------------------------------------------------------------------ frais de publication */

export type PublicationFee = Tables["author_publication_fees"]["Row"];
export const FEE_METHODS: Record<string, string> = {
  mobile_money: "Mobile Money", bank_transfer: "Virement bancaire", cash: "Espèces", other: "Autre",
};

/** Frais d'un ouvrage (null tant que rien n'a été demandé). L'auteur voit les siens, l'admin tous. */
export function usePublicationFee(submissionId: string, enabled = true) {
  return useQuery({
    queryKey: ["publication-fee", submissionId],
    enabled,
    queryFn: async () => {
      const { data, error } = await supabase.from("author_publication_fees").select("*").eq("submission_id", submissionId).maybeSingle();
      if (error) throw error;
      return data as PublicationFee | null;
    },
    // Juste après une demande : on attend la confirmation de l'envoi de l'e-mail.
    refetchInterval: (q) => {
      const f = q.state.data;
      return f?.status === "requested" && !f.email_sent_at && Date.now() - new Date(f.requested_at!).getTime() < 60_000 ? 4000 : false;
    },
  });
}

function useFeeMutation<T extends { submissionId: string }>(fn: (v: T) => Promise<void>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: (_d, v) => Promise.all([
      qc.invalidateQueries({ queryKey: ["publication-fee", v.submissionId] }),
      qc.invalidateQueries({ queryKey: ["admin-author-submissions"] }),
      qc.invalidateQueries({ queryKey: ["author-submission-events", v.submissionId] }),
    ]),
  });
}

/** Approuve l'ouvrage si besoin et envoie la demande de paiement à l'auteur (e-mail + notification). */
export const useAdminRequestFee = () =>
  useFeeMutation(async (v: { submissionId: string; amount: number; message: string }) => {
    const { error } = await supabase.rpc("admin_request_publication_fee", { _submission_id: v.submissionId, _amount: v.amount, _message: v.message });
    if (error) throw error;
  });

export const useAdminSettleFee = () =>
  useFeeMutation(async (v: { submissionId: string; status: "paid" | "waived"; method?: string; reference?: string; note?: string }) => {
    const { error } = await supabase.rpc("admin_settle_publication_fee", {
      _submission_id: v.submissionId, _status: v.status, _method: v.method, _reference: v.reference, _note: v.note,
    });
    if (error) throw error;
  });

export function useAdminPublishSubmission() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, action }: { id: string; action: "publish" | "unpublish" }) => {
      const { data, error } = await supabase.functions.invoke("author-publish", { body: { submission_id: id, action } });
      if (error) {
        // Le message de la fonction est dans le corps de la réponse.
        const ctx = (error as { context?: Response }).context;
        const body = ctx && typeof ctx.json === "function" ? await ctx.json().catch(() => null) : null;
        throw new Error(body?.error || error.message);
      }
      if (data?.error) throw new Error(data.error);
      return data as { publication_id: string; status: string };
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin-author-submissions"] });
      qc.invalidateQueries({ queryKey: ["admin-author-overview"] });
      qc.invalidateQueries({ queryKey: ["publications"] });
    },
  });
}

export function useAdminContracts() {
  return useQuery({
    queryKey: ["admin-author-contracts"],
    queryFn: async () => {
      const { data, error } = await supabase.from("author_contracts").select("*").order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as AuthorContract[];
    },
  });
}

export function useAdminActivateContract() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (contract: AuthorContract) => {
      // Archive l'ancienne version active, puis active la nouvelle (une seule version active).
      const { error: e1 } = await supabase.from("author_contracts").update({ status: "archived" }).eq("status", "active").neq("id", contract.id);
      if (e1) throw e1;
      const { error: e2 } = await supabase.from("author_contracts").update({ status: "active" }).eq("id", contract.id);
      if (e2) throw e2;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin-author-contracts"] });
      qc.invalidateQueries({ queryKey: ["author-contract-active"] });
    },
  });
}

export function useAdminSaveContractDraft() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (c: { id?: string; version: string; title: string; body: string; exclusivity_months: number }) => {
      if (c.id) {
        const { error } = await supabase.from("author_contracts")
          .update({ version: c.version, title: c.title, body: c.body, exclusivity_months: c.exclusivity_months })
          .eq("id", c.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("author_contracts")
          .insert({ version: c.version, title: c.title, body: c.body, exclusivity_months: c.exclusivity_months, status: "draft" });
        if (error) throw error;
      }
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin-author-contracts"] }),
  });
}

export function useAdminAuthorSettings() {
  return useQuery({
    queryKey: ["admin-author-settings"],
    queryFn: async () => {
      const { data, error } = await supabase.from("site_settings").select("id, key, value, label").eq("category", "auteurs").order("key");
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useAdminSaveAuthorSetting() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ key, value }: { key: string; value: string }) => {
      const { data, error } = await supabase.from("site_settings").update({ value }).eq("key", key).eq("category", "auteurs").select("id");
      if (error) throw error;
      if (!data?.length) throw new Error("Réglage non enregistré.");
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin-author-settings"] });
      qc.invalidateQueries({ queryKey: ["author-program-settings"] });
    },
  });
}

/* ------------------------------------------------------------------ lectures (administration) */

export type ReadingOverviewRow = {
  publication_id: string; title: string; author_name: string; pages_counted: number; eligible_pages: number;
  unique_readers: number; sessions: number; flagged_sessions: number;
};
export type FlaggedSessionRow = {
  session_id: string; started_at: string; last_event_at: string | null; reader_email: string | null; title: string | null;
  platform: string | null; events_count: number; pages_counted: number; eligible_pages: number; flag_reasons: string[];
};

/** Mois au format AAAA-MM-01 (heure de Lubumbashi, comme la base). */
export function currentPeriod(d = new Date()) {
  const local = new Date(d.getTime() + 2 * 3600_000);
  return `${local.getUTCFullYear()}-${String(local.getUTCMonth() + 1).padStart(2, "0")}-01`;
}

export function useAdminReadingOverview(period: string) {
  return useQuery({
    queryKey: ["admin-reading-overview", period],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("admin_reading_overview", { _period: period });
      if (error) throw error;
      return (data ?? []) as ReadingOverviewRow[];
    },
  });
}

export function useAdminFlaggedSessions() {
  return useQuery({
    queryKey: ["admin-flagged-sessions"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("admin_flagged_sessions", { _limit: 100 });
      if (error) throw error;
      return (data ?? []) as FlaggedSessionRow[];
    },
  });
}

export function useAdminInvalidateSession() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ sessionId, reason }: { sessionId: string; reason: string }) => {
      const { data, error } = await supabase.rpc("admin_invalidate_session", { _session_id: sessionId, _reason: reason });
      if (error) throw error;
      return data as number;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin-flagged-sessions"] });
      qc.invalidateQueries({ queryKey: ["admin-reading-overview"] });
    },
  });
}

/* ------------------------------------------------------------------ rémunérations */

export type MonthPoint = { period: string; pages: number; amount: number | null };
export type BookStat = {
  publication_id: string; title: string; eligible_pages: number; pages_this_month: number;
  unique_readers: number; revenue: number; monthly: { period: string; pages: number }[];
};
export type AuthorDashboard = {
  submitted: number; published: number; eligible_pages_total: number; eligible_pages_month: number;
  unique_readers: number; month_estimate: number | null; earned_total: number; available: number;
  paid: number; in_progress: number; books: BookStat[]; monthly: MonthPoint[];
};
export type Statement = Tables["monthly_author_statements"]["Row"];
export type StatementBook = { publication_id: string; title: string; pages_read: number; eligible_pages: number; amount: number };
export type RevenuePool = Tables["monthly_revenue_pools"]["Row"];

export function useAuthorDashboard(enabled = true) {
  return useQuery({
    queryKey: ["author-dashboard"],
    enabled,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("author_dashboard");
      if (error) throw error;
      return data as unknown as AuthorDashboard;
    },
  });
}

export function useMyStatements(enabled = true) {
  return useQuery({
    queryKey: ["my-statements"],
    enabled,
    queryFn: async () => {
      const { data, error } = await supabase.from("monthly_author_statements").select("*").eq("status", "closed").order("period", { ascending: false });
      if (error) throw error;
      return (data ?? []) as Statement[];
    },
  });
}

export function useMyAdjustments(enabled = true) {
  return useQuery({
    queryKey: ["my-adjustments"],
    enabled,
    queryFn: async () => {
      const { data, error } = await supabase.from("author_adjustments").select("*").order("created_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useMyPayments(enabled = true) {
  return useQuery({
    queryKey: ["my-author-payments"],
    enabled,
    queryFn: async () => {
      const { data, error } = await supabase.from("author_payments").select("*").order("paid_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useAdminPools() {
  return useQuery({
    queryKey: ["admin-pools"],
    queryFn: async () => {
      const { data, error } = await supabase.from("monthly_revenue_pools").select("*").order("period", { ascending: false });
      if (error) throw error;
      return (data ?? []) as RevenuePool[];
    },
  });
}

export function useAdminStatements(period: string) {
  return useQuery({
    queryKey: ["admin-statements", period],
    queryFn: async () => {
      const { data, error } = await supabase.from("monthly_author_statements").select("*").eq("period", period).order("amount_earned", { ascending: false });
      if (error) throw error;
      return (data ?? []) as Statement[];
    },
  });
}

export function useAdminRoyaltyAction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ period, action }: { period: string; action: "calculate" | "close" }) => {
      const { data, error } = await supabase.rpc(action === "close" ? "admin_close_month" : "admin_calculate_month", { _period: period });
      if (error) throw error;
      return data as Record<string, unknown>;
    },
    onSuccess: (_d, v) => {
      qc.invalidateQueries({ queryKey: ["admin-pools"] });
      qc.invalidateQueries({ queryKey: ["admin-statements", v.period] });
    },
  });
}

export type SubscriptionStats = {
  period: string; active_now: number; new_in_month: number; expired_in_month: number; payments_failed: number;
  by_plan: Record<string, number>;
  revenue: { gross: number; fees: number; refunds: number; net: number; by_provider: Record<string, { payments: number; gross: number; fees: number; fee_rate: number }> };
};

export function useAdminSubscriptionStats(period: string) {
  return useQuery({
    queryKey: ["admin-subscription-stats", period],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("admin_subscription_stats", { _period: period });
      if (error) throw error;
      return data as unknown as SubscriptionStats;
    },
  });
}

/** 1 234,50 USD */
export function formatUSD(n: number | string | null | undefined) {
  const v = Number(n ?? 0);
  const [int, dec] = Math.abs(v).toFixed(2).split(".");
  return `${v < 0 ? "−" : ""}${int.replace(/\B(?=(\d{3})+(?!\d))/g, " ")},${dec} USD`;
}

const SHORT_MONTHS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
const MONTHS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
/** « novembre 2026 » à partir de « 2026-11-01 » */
export function periodLabel(period: string, short = false) {
  const [y, m] = period.split("-").map(Number);
  const name = MONTHS[m - 1] ?? "";
  return short ? `${SHORT_MONTHS[m - 1] ?? ""} ${String(y).slice(2)}` : `${name} ${y}`;
}

/* ------------------------------------------------------------------ retraits et paiements */

export type Withdrawal = Tables["withdrawal_requests"]["Row"];
export type WithdrawalStatus = "pending" | "processing" | "approved" | "paid" | "rejected";
export const WITHDRAWAL_STATUS: Record<WithdrawalStatus, { label: string; className: string }> = {
  pending: { label: "En attente", className: "bg-amber-500/10 text-amber-700 dark:text-amber-300" },
  processing: { label: "En cours de traitement", className: "bg-blue-500/10 text-blue-700 dark:text-blue-300" },
  approved: { label: "Approuvé", className: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" },
  paid: { label: "Payé", className: "bg-primary/15 text-primary" },
  rejected: { label: "Rejeté", className: "bg-destructive/10 text-destructive" },
};
export const PAYOUT_METHODS: Record<string, string> = {
  mpesa: "M-Pesa", airtel_money: "Airtel Money", orange_money: "Orange Money", bank_transfer: "Virement bancaire", other: "Autre",
};

export function useMyWithdrawals(enabled = true) {
  return useQuery({
    queryKey: ["my-withdrawals"],
    enabled,
    queryFn: async () => {
      const { data, error } = await supabase.from("withdrawal_requests").select("*").order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as Withdrawal[];
    },
  });
}

export function useRequestWithdrawal() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (w: { authorProfileId: string; amount: number; method: string; beneficiary_name: string; payment_details: Record<string, string> }) => {
      const { error } = await supabase.from("withdrawal_requests").insert({
        author_profile_id: w.authorProfileId, amount: w.amount, method: w.method,
        beneficiary_name: w.beneficiary_name, payment_details: w.payment_details,
        reference: "", // attribuée par la base (RET-AAAA-NNNNN)
      });
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["my-withdrawals"] });
      qc.invalidateQueries({ queryKey: ["author-dashboard"] });
    },
  });
}

export type AdminWithdrawalRow = {
  id: string; reference: string; author_profile_id: string; pen_name: string; legal_name: string | null; email: string | null;
  amount: number; method: string; beneficiary_name: string; payment_details: Record<string, string>; status: WithdrawalStatus;
  admin_note: string | null; created_at: string; reviewed_at: string | null; available: number; in_progress: number; paid_total: number;
  payment_reference: string | null; payment_method: string | null; paid_at: string | null;
};

export function useAdminWithdrawals() {
  return useQuery({
    queryKey: ["admin-withdrawals"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("admin_withdrawals");
      if (error) throw error;
      return (data ?? []) as unknown as AdminWithdrawalRow[];
    },
  });
}

export function useAdminWithdrawalStatus() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, status, note }: { id: string; status: "processing" | "approved" | "rejected"; note?: string }) => {
      const patch: Tables["withdrawal_requests"]["Update"] = { status };
      if (note?.trim()) patch.admin_note = note.trim();
      const { data, error } = await supabase.from("withdrawal_requests").update(patch).eq("id", id).select("id");
      if (error) throw error;
      if (!data?.length) throw new Error("Demande introuvable ou déjà traitée.");
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin-withdrawals"] }),
  });
}

export function useAdminRecordPayment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (p: { id: string; method: string; reference: string; paidAt: string; note?: string }) => {
      const { error } = await supabase.rpc("admin_record_author_payment", {
        _withdrawal_id: p.id, _method: p.method, _transaction_reference: p.reference,
        _paid_at: new Date(p.paidAt).toISOString(), _note: p.note?.trim() || null,
      });
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin-withdrawals"] }),
  });
}

export function useAdminAuthorBalance(authorProfileId: string | null) {
  return useQuery({
    queryKey: ["admin-author-balance", authorProfileId],
    enabled: !!authorProfileId,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("author_balance", { _author_profile_id: authorProfileId! });
      if (error) throw error;
      return data?.[0] ?? null;
    },
  });
}
