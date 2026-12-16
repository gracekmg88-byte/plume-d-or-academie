// @ts-nocheck
// Robot de vérification des ouvrages soumis (Espace Auteur).
//
//  • { submission_id, trigger } : analyse l'ouvrage et enregistre un rapport (submission_reviews).
//      trigger « author » : l'auteur clique sur « Vérifier mon ouvrage » (brouillon ou corrections) ;
//      trigger « submit » : lancé juste après l'envoi ; trigger « admin » : relancé par l'administration.
//  • { fingerprint_publication } : calcule les empreintes du texte d'un ouvrage déjà publié
//      (administration ou clé de service), pour que les copies puissent être repérées.
//
// Contrôles : PDF lisible, nombre de pages, texte sélectionnable, couverture, résumé, mots-clés,
// biographie, langue, titre déjà présent, même fichier déjà envoyé par un autre compte, passages
// repris d'un ouvrage du catalogue, puis lecture du document par l'IA (cohérence, contenu interdit,
// structure) avec proposition de discipline Dewey, de mots-clés et de résumé.
// Le robot conseille seulement : il ne change jamais le statut d'un ouvrage.
import { createClient } from "npm:@supabase/supabase-js@2";
import { getDocumentProxy } from "npm:unpdf@0.12.1";
import {
  detectLanguage, fingerprint, imageSize, metadataChecks, normalizeTitle, RULES, verdictOf,
} from "../_shared/submission-check.ts";
import { GeminiError, generateJson } from "../_shared/gemini.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const AUTHOR_DAILY_LIMIT = 6;
const INLINE_PDF_MAX = 14 * 1024 * 1024;

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { ...cors, "Content-Type": "application/json" } });

const admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { autoRefreshToken: false, persistSession: false } });

async function caller(req: Request): Promise<{ userId: string | null; service: boolean; isAdmin: boolean } | null> {
  const auth = req.headers.get("Authorization") ?? "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  if (!token) return null;
  if (token === SERVICE_KEY) return { userId: null, service: true, isAdmin: true };
  const anon = createClient(SUPABASE_URL, ANON_KEY);
  const { data, error } = await anon.auth.getClaims(token);
  if (error || !data?.claims?.sub) return null;
  const userId = data.claims.sub as string;
  const { data: role } = await admin.from("user_roles").select("role").eq("user_id", userId).eq("role", "admin").maybeSingle();
  return { userId, service: false, isAdmin: !!role };
}

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function toBase64(bytes: Uint8Array): string {
  let s = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) s += String.fromCharCode(...bytes.subarray(i, i + chunk));
  return btoa(s);
}

/** Nombre maximal de pages lues (réparties dans tout l'ouvrage) : le serveur limite le temps de calcul. */
const MAX_TEXT_PAGES = 120;

/** Pages à lire : toutes si l'ouvrage est court, sinon un échantillon régulier du début à la fin. */
export function samplePages(total: number, max = MAX_TEXT_PAGES): number[] {
  if (total <= max) return Array.from({ length: total }, (_, i) => i + 1);
  const out = new Set<number>();
  for (let k = 0; k < max; k++) out.add(1 + Math.round((k * (total - 1)) / (max - 1)));
  return [...out];
}

/**
 * Pages et texte d'un PDF ; null si le fichier ne s'ouvre pas.
 * Attention : le lecteur PDF s'approprie les octets (ils deviennent inutilisables ensuite) ;
 * calculer l'empreinte SHA-256 et la version base64 AVANT d'appeler cette fonction.
 * `textCharsEstimate` : nombre de caractères estimé pour tout l'ouvrage (détection des PDF scannés).
 */
async function readPdf(bytes: Uint8Array): Promise<{ pages: number; text: string; textCharsEstimate: number; sampled: boolean } | null> {
  try {
    const pdf = await getDocumentProxy(bytes);
    const total = pdf.numPages;
    // Très gros ouvrages : échantillon plus petit, pour rester dans la limite de calcul du serveur.
    const pages = samplePages(total, total > 600 ? 80 : MAX_TEXT_PAGES);
    const parts: string[] = [];
    let chars = 0;
    for (const n of pages) {
      const page = await pdf.getPage(n);
      const content = await page.getTextContent();
      const t = content.items.map((it) => ("str" in it ? it.str : "")).join(" ");
      parts.push(t);
      chars += t.replace(/\s+/g, "").length;
      page.cleanup();
    }
    await pdf.destroy();
    return {
      pages: total,
      text: parts.join("\n"),
      textCharsEstimate: Math.round((chars / Math.max(pages.length, 1)) * total),
      sampled: pages.length < total,
    };
  } catch (e) {
    console.error("PDF illisible :", e?.message ?? e);
    return null;
  }
}

async function download(bucket: string, path: string): Promise<Uint8Array | null> {
  const { data, error } = await admin.storage.from(bucket).download(path);
  if (error || !data) return null;
  return new Uint8Array(await data.arrayBuffer());
}

const AI_SCHEMA = {
  type: "OBJECT",
  properties: {
    content_overview: { type: "STRING" },
    language: { type: "STRING" },
    readable_and_coherent: { type: "BOOLEAN" },
    matches_title_and_summary: { type: "BOOLEAN" },
    document_kind: { type: "STRING", enum: ["livre", "memoire", "tfc", "article", "autre"] },
    structure: {
      type: "OBJECT",
      properties: {
        has_table_of_contents: { type: "BOOLEAN" },
        has_introduction: { type: "BOOLEAN" },
        has_conclusion: { type: "BOOLEAN" },
        has_bibliography: { type: "BOOLEAN" },
      },
    },
    problems: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          type: { type: "STRING", enum: ["contenu_haineux", "contenu_sexuel_explicite", "incitation_violence", "donnees_personnelles", "copie_suspecte", "document_incomplet", "autre"] },
          severity: { type: "STRING", enum: ["warning", "blocking"] },
          detail: { type: "STRING" },
        },
        required: ["type", "severity", "detail"],
      },
    },
    quality_notes: { type: "ARRAY", items: { type: "STRING" } },
    suggested: {
      type: "OBJECT",
      properties: {
        dewey: { type: "STRING" },
        keywords: { type: "ARRAY", items: { type: "STRING" } },
        summary: { type: "STRING" },
      },
    },
  },
  required: ["readable_and_coherent", "matches_title_and_summary", "problems", "suggested"],
};

const AI_SYSTEM =
  "Tu es le comité de lecture de KMG Bibliothèque, bibliothèque numérique académique de la République démocratique du Congo. " +
  "Tu vérifies si un ouvrage soumis par un auteur peut être publié. Tu es juste et précis : tu ne signales un problème que s'il est réel " +
  "et tu cites la page ou le passage concerné quand c'est possible. Contenus interdits : haine ou discrimination, contenu sexuel explicite, " +
  "incitation à la violence, données personnelles d'autrui (numéros, adresses, documents d'identité). Un document illisible, vide, " +
  "incomplet ou sans rapport avec son titre doit être signalé. Les opinions religieuses, politiques ou critiques argumentées sont permises. " +
  "Réponds en français, uniquement en JSON.";

async function aiReview(sub, pdfBase64: string | null, text: string) {
  const fiche =
    `Fiche déposée par l'auteur :\nTitre : ${sub.title}\nSous-titre : ${sub.subtitle ?? "—"}\nAuteur : ${sub.author_name}\n` +
    `Type : ${sub.category}\nCatégorie : ${sub.genre ?? "—"}\nLangue déclarée : ${sub.language}\nRésumé : ${sub.summary ?? "—"}\n` +
    `Mots-clés : ${(sub.keywords ?? []).join(", ") || "—"}\n\n` +
    "Vérifie le document et propose : une discipline de la classification décimale de Dewey (trois chiffres, une division comme 340 ou 610), " +
    "5 à 8 mots-clés en français, et un résumé de présentation de 5 à 8 lignes fidèle au contenu (sans inventer).";
  const parts = pdfBase64
    ? [{ inlineData: { mimeType: "application/pdf", data: pdfBase64 } }, { text: fiche }]
    : [{
        text: fiche + "\n\nLe fichier est trop lourd pour être joint : voici des extraits du texte (début, milieu, fin).\n\n" +
          text.slice(0, 40000) + "\n[…]\n" + text.slice(Math.floor(text.length / 2), Math.floor(text.length / 2) + 10000) + "\n[…]\n" + text.slice(-10000),
      }];
  return await generateJson(AI_SYSTEM, parts, AI_SCHEMA);
}

const PROBLEM_LABELS: Record<string, string> = {
  contenu_haineux: "Propos haineux ou discriminatoires",
  contenu_sexuel_explicite: "Contenu sexuel explicite",
  incitation_violence: "Incitation à la violence",
  donnees_personnelles: "Données personnelles d'autrui",
  copie_suspecte: "Passages qui semblent copiés",
  document_incomplet: "Document incomplet",
  autre: "Point signalé par la lecture",
};

async function fingerprintPublication(id: string) {
  const { data: pub } = await admin.from("publications")
    .select("id, title, file_url, premium_file_path, access_level").eq("id", id).maybeSingle();
  if (!pub) return json({ error: "Ouvrage introuvable." }, 404);
  let bytes: Uint8Array | null = null;
  if (pub.premium_file_path) bytes = await download("premium-files", pub.premium_file_path);
  if (!bytes && pub.file_url) {
    const r = await fetch(pub.file_url);
    if (r.ok) bytes = new Uint8Array(await r.arrayBuffer());
  }
  if (!bytes) return json({ error: "Fichier introuvable." }, 404);
  const read = await readPdf(bytes);
  if (!read) return json({ error: "PDF illisible." }, 422);
  const hashes = fingerprint(read.text);
  const { error } = await admin.from("text_fingerprints").upsert({
    source_type: "publication", source_id: pub.id, owner_user_id: null, hashes,
    word_count: read.text.split(/\s+/).length, updated_at: new Date().toISOString(),
  });
  if (error) return json({ error: error.message }, 500);
  return json({ ok: true, id: pub.id, pages: read.pages, hashes: hashes.length });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Méthode non autorisée." }, 405);

  const who = await caller(req);
  if (!who) return json({ error: "Connectez-vous." }, 401);

  let body;
  try { body = await req.json(); } catch { return json({ error: "Requête invalide." }, 400); }

  if (body?.fingerprint_publication) {
    if (!who.isAdmin) return json({ error: "Réservé à l'administration." }, 403);
    if (!UUID_RE.test(body.fingerprint_publication)) return json({ error: "Identifiant invalide." }, 400);
    return await fingerprintPublication(body.fingerprint_publication);
  }

  const id = body?.submission_id;
  const trigger = ["author", "submit", "admin"].includes(body?.trigger) ? body.trigger : "author";
  if (!UUID_RE.test(id ?? "")) return json({ error: "Identifiant invalide." }, 400);

  const { data: sub } = await admin.from("author_submissions").select("*").eq("id", id).maybeSingle();
  if (!sub) return json({ error: "Ouvrage introuvable." }, 404);

  const owner = !!who.userId && sub.user_id === who.userId;
  if (!owner && !who.isAdmin) return json({ error: "Accès refusé." }, 403);
  if (!who.isAdmin && trigger === "admin") return json({ error: "Accès refusé." }, 403);
  if (!who.isAdmin && !["draft", "changes_requested", "submitted"].includes(sub.status)) {
    return json({ error: "Cet ouvrage est déjà en cours de traitement par l'équipe KMG." }, 409);
  }
  if (!sub.pdf_path) return json({ error: "Envoyez d'abord le fichier PDF de l'ouvrage." }, 422);

  if (!who.isAdmin) {
    const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
    const { count } = await admin.from("submission_reviews").select("id", { count: "exact", head: true })
      .eq("submission_id", sub.id).gte("created_at", since);
    if ((count ?? 0) >= AUTHOR_DAILY_LIMIT) {
      return json({ error: `Vous avez déjà lancé ${AUTHOR_DAILY_LIMIT} vérifications aujourd'hui pour cet ouvrage. Réessayez demain.` }, 429);
    }
  }

  const pdfBytes = await download("author-submissions", sub.pdf_path);
  if (!pdfBytes) return json({ error: "Le fichier PDF est introuvable : envoyez-le à nouveau." }, 422);
  const coverBytes = sub.cover_path ? await download("author-submissions", sub.cover_path) : null;

  const pdfSha = await sha256Hex(pdfBytes);
  const pdfSize = pdfBytes.length;
  // Préparé avant la lecture : le lecteur PDF rend ensuite les octets inutilisables.
  const pdfBase64 = pdfSize <= INLINE_PDF_MAX ? toBase64(pdfBytes) : null;
  const read = await readPdf(pdfBytes);
  const text = read?.text ?? "";

  const checks = metadataChecks({
    category: sub.category,
    declaredPages: sub.page_count,
    realPages: read?.pages ?? null,
    textChars: read?.textCharsEstimate ?? 0,
    summary: sub.summary,
    keywords: sub.keywords ?? [],
    authorBio: sub.author_bio,
    declaredLanguage: sub.language,
    detectedLanguage: detectLanguage(text),
    cover: coverBytes ? imageSize(coverBytes) : null,
    coverPresent: !!coverBytes,
  });

  // Même fichier déjà envoyé pour un autre ouvrage par un autre compte.
  const { data: sameFile } = await admin.from("submission_reviews")
    .select("submission_id, author_submissions!inner(user_id, title)")
    .eq("pdf_sha256", pdfSha).neq("submission_id", sub.id).limit(5);
  const foreign = (sameFile ?? []).find((r) => r.author_submissions?.user_id !== sub.user_id);
  if (foreign) {
    // Le titre d'un dépôt d'un autre auteur n'est jamais montré (il reste confidentiel).
    checks.push({ id: "same_file", level: "blocking", label: "Ce fichier a déjà été envoyé depuis un autre compte", detail: "Le même PDF figure dans le dossier d'un autre auteur : l'équipe KMG vérifiera." });
  }

  // Titre déjà présent dans le catalogue.
  const { data: pubs } = await admin.from("publications").select("id, title").eq("is_published", true);
  const t = normalizeTitle(sub.title);
  const sameTitle = (pubs ?? []).find((p) => p.id !== sub.publication_id && normalizeTitle(p.title) === t);
  if (sameTitle) checks.push({ id: "same_title", level: "warning", label: "Un ouvrage du catalogue porte déjà ce titre", detail: `« ${sameTitle.title} » : vérifiez qu'il ne s'agit pas du même ouvrage.` });

  // Passages repris d'un ouvrage du catalogue ou d'un autre dépôt.
  const hashes = fingerprint(text);
  let similar = [];
  if (hashes.length >= 30) {
    const { data: matches, error: mErr } = await admin.rpc("kmg_fingerprint_matches", {
      p_hashes: hashes, p_exclude_submission: sub.id, p_exclude_user: sub.user_id,
      p_exclude_publication: sub.publication_id, p_min: 0.05,
    });
    if (mErr) console.error("Comparaison :", mErr.message);
    // Le rapport est lisible par l'auteur : les dépôts des autres auteurs restent anonymes.
    similar = (matches ?? []).map((m) => ({
      type: m.source_type,
      id: m.source_type === "publication" ? m.source_id : null,
      title: m.source_type === "publication" ? m.title : "un manuscrit déposé par un autre auteur",
      share: Math.round(m.containment * 100) / 100,
    }));
    const top = similar[0];
    if (top && top.share >= RULES.copyBlock) {
      checks.push({ id: "copy", level: "blocking", label: "Texte repris d'un autre ouvrage", detail: `Environ ${Math.round(top.share * 100)} % du texte se retrouve dans « ${top.title} ».` });
    } else if (top && top.share >= RULES.copyWarn) {
      checks.push({ id: "copy", level: "warning", label: "Passages communs avec un autre ouvrage", detail: `Environ ${Math.round(top.share * 100)} % du texte se retrouve dans « ${top.title} » : citations à vérifier.` });
    } else {
      checks.push({ id: "copy", level: "ok", label: "Aucune reprise importante d'un ouvrage du catalogue" });
    }
    await admin.from("text_fingerprints").upsert({
      source_type: "submission", source_id: sub.id, owner_user_id: sub.user_id, hashes,
      word_count: text.split(/\s+/).length, updated_at: new Date().toISOString(),
    });
  }

  // Lecture par l'IA.
  let ai = null;
  let suggestions = null;
  if (read) {
    try {
      ai = await aiReview(sub, pdfBase64, text);
      if (ai.readable_and_coherent === false) {
        checks.push({ id: "ai_coherent", level: "blocking", label: "Le texte ne semble pas lisible ou cohérent", detail: ai.content_overview ?? undefined });
      }
      if (ai.matches_title_and_summary === false) {
        checks.push({ id: "ai_match", level: "warning", label: "Le contenu ne correspond pas bien au titre ou au résumé" });
      }
      for (const p of ai.problems ?? []) {
        checks.push({
          id: `ai_${p.type}`, level: p.severity === "blocking" ? "blocking" : "warning",
          label: PROBLEM_LABELS[p.type] ?? PROBLEM_LABELS.autre, detail: String(p.detail ?? "").slice(0, 600),
        });
      }
      if (sub.category === "article" && ai.structure && ai.structure.has_bibliography === false) {
        checks.push({ id: "ai_biblio", level: "warning", label: "Bibliographie absente", detail: "Un article scientifique cite ses sources." });
      }
      const dewey = /^[0-9]{3}$/.test(ai.suggested?.dewey ?? "") ? ai.suggested.dewey.slice(0, 2) + "0" : null;
      suggestions = {
        dewey,
        keywords: (ai.suggested?.keywords ?? []).map((k) => String(k).trim()).filter(Boolean).slice(0, 8),
        summary: String(ai.suggested?.summary ?? "").trim().slice(0, 2000) || null,
      };
    } catch (e) {
      console.error("IA :", e?.message ?? e);
      checks.push({
        id: "ai_unavailable", level: "warning", label: "Lecture par l'IA indisponible pour le moment",
        detail: e instanceof GeminiError && e.status === 402 ? "Quota du service IA atteint." : "Les autres contrôles ont bien été faits.",
      });
    }
  }

  const { verdict, score } = verdictOf(checks);
  const { data: saved, error: saveErr } = await admin.from("submission_reviews").insert({
    submission_id: sub.id, version: sub.version, pdf_path: sub.pdf_path, pdf_sha256: pdfSha, trigger,
    verdict, score, real_page_count: read?.pages ?? null, text_chars: text.length,
    checks, ai, suggestions, similar_works: similar, requested_by: who.userId,
  }).select().single();
  if (saveErr) {
    console.error("Enregistrement :", saveErr.message);
    return json({ error: "Le rapport n'a pas pu être enregistré." }, 500);
  }
  return json(saved);
});
