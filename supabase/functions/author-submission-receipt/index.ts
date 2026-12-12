// @ts-nocheck
// E-mail « bonne réception » à l'auteur après la soumission d'un ouvrage (Espace Auteur).
//
// Appelée par le déclencheur author_submission_receipt (base de données, clé de service) quand un
// ouvrage passe au statut « Soumis ». Fonctionne donc quel que soit l'endroit d'où l'auteur soumet
// (site ou appli, ancienne ou nouvelle version).
//
// Anti-doublon : une ligne par (ouvrage, version) dans author_submission_receipts, réservée AVANT
// l'envoi ; si l'envoi échoue, la réservation est retirée pour permettre un nouvel essai.
import { createClient } from "npm:@supabase/supabase-js@2";
import { buildReceiptEmail } from "../_shared/author-receipt.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const SITE_URL = (Deno.env.get("SITE_URL") ?? "https://www.kmgbibliotheque.com").replace(/\/+$/, "");
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "Méthode non autorisée" }, 405);
  const auth = req.headers.get("Authorization") ?? "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  if (!(await isServiceKey(token))) return json({ error: "Non autorisé" }, 401);

  const body = await req.json().catch(() => ({}));
  const id = String(body?.submission_id ?? "");
  const dryRun = body?.dry_run === true;
  // Aperçu (essai) : envoie l'e-mail tel quel à une adresse de l'équipe KMG, quel que soit le statut,
  // sans rien enregistrer. Réservé à la clé de service (vérifiée plus haut).
  const PREVIEW_ALLOWED = ["kmgmultiservices98@gmail.com"];
  const previewTo = typeof body?.preview_to === "string" ? body.preview_to.trim().toLowerCase() : "";
  if (previewTo && !PREVIEW_ALLOWED.includes(previewTo)) return json({ error: "Adresse d'aperçu non autorisée" }, 400);
  if (!UUID_RE.test(id)) return json({ error: "submission_id invalide" }, 400);

  const admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });

  const { data: sub, error: subErr } = await admin
    .from("author_submissions")
    .select("id, reference, title, version, status, user_id, author_profile_id")
    .eq("id", id)
    .maybeSingle();
  if (subErr) return json({ error: subErr.message }, 500);
  if (!sub) return json({ error: "Ouvrage introuvable" }, 404);
  if (sub.status !== "submitted" && !previewTo) return json({ skipped: "statut " + sub.status });
  if (!sub.user_id) return json({ skipped: "aucun compte lié" });

  const { data: u, error: uErr } = await admin.auth.admin.getUserById(sub.user_id);
  if (uErr || !u?.user?.email) return json({ skipped: "adresse e-mail inconnue" });
  const { data: prof } = await admin.from("author_profiles").select("pen_name").eq("id", sub.author_profile_id).maybeSingle();

  const mail = buildReceiptEmail({
    name: prof?.pen_name ?? null,
    title: sub.title,
    reference: sub.reference,
    version: sub.version,
    siteUrl: SITE_URL,
  });
  if (dryRun) return json({ dry_run: true, subject: mail.subject, to_domain: u.user.email.split("@")[1] });

  if (previewTo) {
    try {
      await sendMail(previewTo, { ...mail, subject: "[Aperçu] " + mail.subject });
      return json({ preview_sent: true });
    } catch (e) {
      return json({ error: String(e?.message ?? e) }, 502);
    }
  }

  // Réservation (anti-doublon) avant l'envoi.
  const { error: resErr } = await admin
    .from("author_submission_receipts")
    .insert({ submission_id: sub.id, version: sub.version });
  if (resErr) {
    if (resErr.code === "23505") return json({ skipped: "déjà envoyé" });
    return json({ error: resErr.message }, 500);
  }

  try {
    const sent = await sendMail(u.user.email, mail);
    await admin.from("author_submission_receipts")
      .update({ email_id: sent?.id ?? null })
      .eq("submission_id", sub.id).eq("version", sub.version);
    return json({ sent: true });
  } catch (e) {
    await admin.from("author_submission_receipts").delete().eq("submission_id", sub.id).eq("version", sub.version);
    console.error("author-submission-receipt", e);
    return json({ error: String(e?.message ?? e) }, 502);
  }
});
