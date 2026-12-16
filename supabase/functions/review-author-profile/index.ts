// @ts-nocheck
// Robot de vérification des profils Espace Auteur.
//
// Appelé par la base (clé de service) à chaque nouvelle demande d'auteur (trigger « signup ») et à
// chaque modification d'un profil encore en attente (« update »), ou par l'administration (« admin »).
// Contrôles : nom d'auteur, nom complet, biographie, téléphone, pays et ville, adresse e-mail
// confirmée, doubles comptes (même téléphone ou même nom complet), nom d'un auteur du catalogue déjà
// rattaché à un autre compte, puis avis de l'IA sur la biographie (cohérence, contenu inapproprié,
// usurpation d'identité, publicité).
// Validation automatique uniquement si le réglage author_auto_approve vaut « true » et que tout est vert.
import { createClient } from "npm:@supabase/supabase-js@2";
import { normalizePhone, profileChecks, sameName } from "../_shared/profile-check.ts";
import { verdictOf } from "../_shared/submission-check.ts";
import { generateJson } from "../_shared/gemini.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAILY_LIMIT = 10;

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { ...cors, "Content-Type": "application/json" } });

const admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { autoRefreshToken: false, persistSession: false } });

/** Clé de service (ancien format JWT ou nouveau sb_secret_…), comme author-submission-receipt. */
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

async function caller(req: Request) {
  const auth = req.headers.get("Authorization") ?? "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  if (!token) return null;
  if (await isServiceKey(token)) return { userId: null, isAdmin: true, service: true };
  const anon = createClient(SUPABASE_URL, ANON_KEY);
  const { data, error } = await anon.auth.getClaims(token);
  if (error || !data?.claims?.sub) return null;
  const userId = data.claims.sub as string;
  const { data: role } = await admin.from("user_roles").select("role").eq("user_id", userId).eq("role", "admin").maybeSingle();
  return { userId, isAdmin: !!role, service: false };
}

const AI_SCHEMA = {
  type: "OBJECT",
  properties: {
    overview: { type: "STRING" },
    coherent: { type: "BOOLEAN" },
    problems: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          type: { type: "STRING", enum: ["contenu_inapproprie", "usurpation_identite", "publicite_ou_spam", "incoherence", "autre"] },
          severity: { type: "STRING", enum: ["warning", "blocking"] },
          detail: { type: "STRING" },
        },
        required: ["type", "severity", "detail"],
      },
    },
  },
  required: ["coherent", "problems"],
};

const AI_SYSTEM =
  "Tu vérifies les demandes d'inscription des auteurs de KMG Bibliothèque, bibliothèque numérique de la République démocratique du Congo. " +
  "Tu lis le nom d'auteur, le nom complet et la biographie. Signale seulement les vrais problèmes : biographie incohérente ou sans rapport " +
  "avec l'écriture, propos injurieux ou haineux, publicité ou spam, personne qui semble se faire passer pour un auteur célèbre (par exemple " +
  "un écrivain étranger connu dont le nom complet ne correspond pas). Un auteur débutant, une biographie modeste ou religieuse est normal. " +
  "« blocking » seulement pour un problème grave et certain. Réponds en français, uniquement en JSON.";

const AI_LABELS: Record<string, string> = {
  contenu_inapproprie: "Contenu inapproprié dans la biographie",
  usurpation_identite: "Nom d'un auteur connu : identité à vérifier",
  publicite_ou_spam: "Biographie publicitaire ou indésirable",
  incoherence: "Biographie peu cohérente",
  autre: "Point signalé par la lecture",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Méthode non autorisée." }, 405);

  const who = await caller(req);
  if (!who) return json({ error: "Connectez-vous." }, 401);

  let body;
  try { body = await req.json(); } catch { return json({ error: "Requête invalide." }, 400); }
  const id = body?.profile_id;
  if (!UUID_RE.test(id ?? "")) return json({ error: "Identifiant invalide." }, 400);
  const requested = ["signup", "update", "author", "admin"].includes(body?.trigger) ? body.trigger : "author";
  // Seule la base (clé de service) déclenche « signup » / « update » ; un administrateur « admin ».
  const trigger = who.service ? requested : who.isAdmin ? "admin" : "author";

  const { data: profile } = await admin.from("author_profiles").select("*").eq("id", id).maybeSingle();
  if (!profile) return json({ error: "Profil introuvable." }, 404);
  if (!who.isAdmin && profile.user_id !== who.userId) return json({ error: "Accès refusé." }, 403);

  const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const { count } = await admin.from("author_profile_reviews").select("id", { count: "exact", head: true })
    .eq("author_profile_id", id).gte("created_at", since);
  if ((count ?? 0) >= DAILY_LIMIT && trigger !== "admin") {
    return json({ error: "Trop de vérifications aujourd'hui pour ce profil. Réessayez demain." }, 429);
  }

  // Adresse e-mail confirmée ?
  let emailConfirmed = false;
  if (profile.user_id) {
    const { data: u } = await admin.auth.admin.getUserById(profile.user_id);
    emailConfirmed = !!u?.user?.email_confirmed_at;
  }

  const checks = profileChecks({ ...profile, emailConfirmed });

  // Doubles comptes : même téléphone ou même nom complet sur un autre profil.
  const { data: others } = await admin.from("author_profiles")
    .select("id, pen_name, legal_name, phone, status").neq("id", id);
  const phone = normalizePhone(profile.phone);
  const twins = (others ?? []).filter((o) =>
    (phone && normalizePhone(o.phone) === phone) || (profile.legal_name && sameName(o.legal_name, profile.legal_name)));
  if (twins.length) {
    const banned = twins.some((t) => t.status === "suspended" || t.status === "rejected");
    checks.push({
      id: "duplicate",
      level: banned ? "blocking" : "warning",
      label: banned ? "Même identité qu'un compte refusé ou suspendu" : "Peut-être un deuxième compte",
      detail: `Même téléphone ou même nom complet qu'un autre profil auteur (${twins.map((t) => t.pen_name).join(", ")}).`,
    });
  }

  // Nom d'un auteur du catalogue déjà rattaché à un autre compte (usurpation possible).
  const { data: authors } = await admin.from("authors").select("id, name, slug");
  const sameAuthor = (authors ?? []).find((a) => a.id !== profile.author_id && sameName(a.name, profile.pen_name));
  if (sameAuthor) {
    const { data: holders } = await admin.from("author_profiles").select("id").eq("author_id", sameAuthor.id).neq("id", id).limit(1);
    const claimed = (holders ?? []).length > 0;
    checks.push({
      id: "catalog_name",
      level: "warning",
      label: claimed ? "Nom d'un auteur déjà inscrit" : "Nom d'un auteur déjà présent au catalogue",
      detail: `Fiche « ${sameAuthor.name} » (/auteur/${sameAuthor.slug}) : vérifiez qu'il s'agit bien de la même personne avant de rattacher ce compte.`,
    });
  }

  // Avis de l'IA sur la biographie.
  let ai = null;
  if ((profile.biography ?? "").trim().length >= 30) {
    try {
      ai = await generateJson(AI_SYSTEM, [{
        text: `Nom d'auteur : ${profile.pen_name}\nNom complet : ${profile.legal_name ?? "—"}\nPays / ville : ${profile.country ?? "—"} / ${profile.city ?? "—"}\n\nBiographie :\n${profile.biography}`,
      }], AI_SCHEMA);
      if (ai.coherent === false) checks.push({ id: "ai_coherent", level: "warning", label: AI_LABELS.incoherence, detail: ai.overview ?? undefined });
      for (const p of ai.problems ?? []) {
        checks.push({
          id: `ai_${p.type}`, level: p.severity === "blocking" ? "blocking" : "warning",
          label: AI_LABELS[p.type] ?? AI_LABELS.autre, detail: String(p.detail ?? "").slice(0, 600),
        });
      }
    } catch (e) {
      console.error("IA :", e?.message ?? e);
      checks.push({ id: "ai_unavailable", level: "warning", label: "Lecture par l'IA indisponible pour le moment", detail: "Les autres contrôles ont bien été faits." });
    }
  }

  const { verdict, score } = verdictOf(checks);

  // Validation automatique (réglage désactivé par défaut) : profil en attente et entièrement vert.
  let autoApproved = false;
  if (verdict === "ok" && profile.status === "pending" && (trigger === "signup" || trigger === "update")) {
    const { data: setting } = await admin.from("site_settings").select("value").eq("key", "author_auto_approve").maybeSingle();
    if (setting?.value === "true") {
      const { error } = await admin.from("author_profiles")
        .update({ status: "approved", admin_note: "Profil validé automatiquement : tous les contrôles du robot de vérification sont conformes." })
        .eq("id", id).eq("status", "pending");
      if (error) console.error("Validation automatique :", error.message);
      else autoApproved = true;
    }
  }

  const { data: saved, error: saveErr } = await admin.from("author_profile_reviews").insert({
    author_profile_id: id, trigger, verdict, score, checks, ai, auto_approved: autoApproved, requested_by: who.userId,
  }).select().single();
  if (saveErr) {
    console.error("Enregistrement :", saveErr.message);
    return json({ error: "Le rapport n'a pas pu être enregistré." }, 500);
  }
  return json(saved);
});
