// @ts-nocheck
// E-mails automatiques aux auteurs (Espace Auteur) :
//  • « bonne réception » quand un ouvrage est soumis (kind absent ou "submitted") ;
//  • chaque décision sur un ouvrage : under_review, changes_requested, approved, published, rejected ;
//  • demande de paiement des frais de publication : payment_request ;
//  • chaque décision sur le compte auteur : profile_approved, profile_rejected, profile_suspended.
//
// Appelée par les déclencheurs de la base (clé de service) : author_submission_receipt et
// author_decision_email (migrations 20261212100000 et 20261212140000). Fonctionne quel que soit
// l'endroit d'où l'action est faite (site, appli, ancienne ou nouvelle version).
//
// Anti-doublon : réservation AVANT l'envoi (author_submission_receipts pour la réception,
// author_email_log pour les décisions, clé unique fournie par le déclencheur). Si l'envoi échoue,
// la réservation est retirée. Si l'état a changé entre-temps (ex. vérification commencée puis
// approuvée aussitôt), l'e-mail devenu périmé n'est pas envoyé.
import { createClient } from "npm:@supabase/supabase-js@2";
import { buildDecisionEmail, buildPaymentEmail, buildReceiptEmail, DECISION_KINDS } from "../_shared/author-receipt.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const SITE_URL = (Deno.env.get("SITE_URL") ?? "https://www.kmgbibliotheque.com").replace(/\/+$/, "");
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Aperçu (essai) : l'e-mail réel est envoyé à une adresse de l'équipe KMG, sans rien enregistrer.
const PREVIEW_ALLOWED = ["kmgmultiservices98@gmail.com"];

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });

/** Clé de service (ancien format JWT ou nouveau sb_secret_…) : même contrôle que subscription-reminders. */
async function isServiceKey(token: string): Promise<boolean> {
  if (!token) return false;
  if (token === SERVICE_KEY) return true;
  if (!token.startsWith("sb_secret_") && !token.startsWith("eyJ")) return false;
  try {
    const r = await fetch(`${SUPABASE_URL}/auth/v1/admin/users?page=1&per_page=1`, {
      headers: { apikey: token, Authorization: `Bearer ${token}` },
    });
    return r.ok;
  } catch {
    return false;
  }
}

async function sendMail(to: string, mail: { subject: string; html: string; text: string }) {
  const key = Deno.env.get("RESEND_API_KEY");
  if (!key) throw new Error("RESEND_API_KEY absente");
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: Deno.env.get("EMAIL_FROM") ?? "KMG Bibliothèque <noreply@kmgbibliotheque.com>",
      to: [to],
      subject: mail.subject,
      html: mail.html,
      text: mail.text,
    }),
  });
  if (!r.ok) throw new Error(`Resend ${r.status} ${(await r.text()).slice(0, 300)}`);
  return await r.json().catch(() => ({}));
}

/** Réserve, envoie, puis note l'identifiant d'envoi — ou retire la réservation en cas d'échec. */
async function reserveAndSend(admin, table: string, match: Record<string, unknown>, to: string, mail) {
  const { error: resErr } = await admin.from(table).insert(match);
  if (resErr) {
    if (resErr.code === "23505") return json({ skipped: "déjà envoyé" });
    return json({ error: resErr.message }, 500);
  }
  try {
    const sent = await sendMail(to, mail);
    let q = admin.from(table).update({ email_id: sent?.id ?? null });
    for (const [k, v] of Object.entries(match)) q = q.eq(k, v);
    await q;
    return json({ sent: true });
  } catch (e) {
    let q = admin.from(table).delete();
    for (const [k, v] of Object.entries(match)) q = q.eq(k, v);
    await q;
    console.error("author-submission-receipt", e);
    return json({ error: String(e?.message ?? e) }, 502);
  }
}

async function emailOf(admin, userId: string | null): Promise<string | null> {
  if (!userId) return null;
  const { data, error } = await admin.auth.admin.getUserById(userId);
  return error ? null : data?.user?.email ?? null;
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "Méthode non autorisée" }, 405);
  const auth = req.headers.get("Authorization") ?? "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  if (!(await isServiceKey(token))) return json({ error: "Non autorisé" }, 401);

  const body = await req.json().catch(() => ({}));
  const kind = String(body?.kind ?? "submitted");
  const dryRun = body?.dry_run === true;
  const previewTo = typeof body?.preview_to === "string" ? body.preview_to.trim().toLowerCase() : "";
  if (previewTo && !PREVIEW_ALLOWED.includes(previewTo)) return json({ error: "Adresse d'aperçu non autorisée" }, 400);
  if (kind !== "submitted" && kind !== "payment_request" && !DECISION_KINDS.includes(kind)) return json({ error: "kind inconnu" }, 400);

  const admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });
  const deliver = async (to: string | null, mail, table: string, match: Record<string, unknown>) => {
    if (dryRun) return json({ dry_run: true, subject: mail.subject, to_domain: to?.split("@")[1] ?? null });
    if (previewTo) {
      try { await sendMail(previewTo, { ...mail, subject: "[Aperçu] " + mail.subject }); return json({ preview_sent: true }); }
      catch (e) { return json({ error: String(e?.message ?? e) }, 502); }
    }
    if (!to) return json({ skipped: "adresse e-mail inconnue" });
    return reserveAndSend(admin, table, match, to, mail);
  };

  // ── Décision sur le compte auteur ──────────────────────────────────────────────────────
  if (kind.startsWith("profile_")) {
    const id = String(body?.profile_id ?? "");
    if (!UUID_RE.test(id)) return json({ error: "profile_id invalide" }, 400);
    const { data: prof, error } = await admin.from("author_profiles")
      .select("id, user_id, pen_name, status, admin_note").eq("id", id).maybeSingle();
    if (error) return json({ error: error.message }, 500);
    if (!prof) return json({ error: "Compte auteur introuvable" }, 404);
    if (`profile_${prof.status}` !== kind && !previewTo && !dryRun) return json({ skipped: "état changé : " + prof.status });
    const mail = buildDecisionEmail({ kind, name: prof.pen_name, note: prof.admin_note, siteUrl: SITE_URL });
    const key = String(body?.key ?? `profile:${id}:${kind}`);
    return deliver(await emailOf(admin, prof.user_id), mail, "author_email_log", { key });
  }

  // ── Ouvrage ────────────────────────────────────────────────────────────────────────────
  const id = String(body?.submission_id ?? "");
  if (!UUID_RE.test(id)) return json({ error: "submission_id invalide" }, 400);
  const { data: sub, error: subErr } = await admin
    .from("author_submissions")
    .select("id, reference, title, version, status, user_id, author_profile_id, admin_note, rejection_reason")
    .eq("id", id)
    .maybeSingle();
  if (subErr) return json({ error: subErr.message }, 500);
  if (!sub) return json({ error: "Ouvrage introuvable" }, 404);

  // ── Frais de publication ─────────────────────────────────────────────────────────────
  if (kind === "payment_request") {
    const { data: fee, error: feeErr } = await admin.from("author_publication_fees")
      .select("status, amount, message, requested_at").eq("submission_id", id).maybeSingle();
    if (feeErr) return json({ error: feeErr.message }, 500);
    if (!fee?.message || fee.status !== "requested") return json({ skipped: "aucun paiement en attente" });
    const mail = buildPaymentEmail({
      title: sub.title, reference: sub.reference, amount: Number(fee.amount), message: fee.message, siteUrl: SITE_URL,
    });
    const key = String(body?.key ?? `fee:${id}:${fee.requested_at}`);
    const res = await deliver(await emailOf(admin, sub.user_id), mail, "author_email_log", { key });
    // L'administration voit à l'écran que l'e-mail est bien parti.
    if ((await res.clone().json()).sent) {
      await admin.from("author_publication_fees").update({ email_sent_at: new Date().toISOString() })
        .eq("submission_id", id).eq("requested_at", fee.requested_at);
    }
    return res;
  }

  if (sub.status !== kind && !previewTo && !dryRun) return json({ skipped: "état changé : " + sub.status });
  const { data: prof } = await admin.from("author_profiles").select("pen_name").eq("id", sub.author_profile_id).maybeSingle();
  const to = await emailOf(admin, sub.user_id);

  if (kind === "submitted") {
    const mail = buildReceiptEmail({
      name: prof?.pen_name ?? null, title: sub.title, reference: sub.reference, version: sub.version, siteUrl: SITE_URL,
    });
    return deliver(to, mail, "author_submission_receipts", { submission_id: sub.id, version: sub.version });
  }

  const note = kind === "rejected" ? sub.rejection_reason
    : kind === "changes_requested" || kind === "approved" ? sub.admin_note : null;
  const mail = buildDecisionEmail({
    kind, name: prof?.pen_name ?? null, title: sub.title, reference: sub.reference, note, siteUrl: SITE_URL,
  });
  const key = String(body?.key ?? `sub:${id}:${kind}:v${sub.version}`);
  return deliver(to, mail, "author_email_log", { key });
});
