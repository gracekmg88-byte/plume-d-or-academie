// @ts-nocheck
// Robot de vérification des mémoires étudiants, réservé à l'administration.
//   { submission_id } : contrôle le dépôt et enregistre un rapport (student_submission_reviews).
// Il conseille seulement : il ne change jamais le statut d'un dépôt.
import { createClient } from "npm:@supabase/supabase-js@2";
import { getDocumentProxy } from "npm:unpdf@0.12.1";
import { fingerprint, imageSize, normalizeTitle, RULES, verdictOf } from "../_shared/submission-check.ts";
import { aiChecks, fileChecks, STUDENT_AI_SCHEMA, STUDENT_AI_SYSTEM } from "../_shared/student-check.ts";
import { GeminiError, generateJson } from "../_shared/gemini.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const INLINE_PDF_MAX = 14 * 1024 * 1024;
const MAX_TEXT_PAGES = 120;

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { ...cors, "Content-Type": "application/json" } });
const admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { autoRefreshToken: false, persistSession: false } });

/** Identifiant de l'administrateur connecté ; null pour toute autre personne. */
async function adminId(req: Request): Promise<string | null> {
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
  if (!token) return null;
  const { data, error } = await createClient(SUPABASE_URL, ANON_KEY).auth.getClaims(token);
  const userId = data?.claims?.sub;
  if (error || !userId) return null;
  const { data: role } = await admin.from("user_roles").select("role").eq("user_id", userId).eq("role", "admin").maybeSingle();
  return role ? userId : null;
}

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  return [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function toBase64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

/** Lecture du PDF. Les octets deviennent inutilisables ensuite : calculer empreinte et base64 avant. */
async function readPdf(bytes: Uint8Array) {
  try {
    const pdf = await getDocumentProxy(bytes);
    const total = pdf.numPages;
    const count = Math.min(total, MAX_TEXT_PAGES);
    const parts: string[] = [];
    let chars = 0;
    for (let k = 0; k < count; k++) {
      const n = total <= count ? k + 1 : 1 + Math.round((k * (total - 1)) / (count - 1));
      const page = await pdf.getPage(n);
      const t = (await page.getTextContent()).items.map((it) => ("str" in it ? it.str : "")).join(" ");
      parts.push(t);
      chars += t.replace(/\s+/g, "").length;
      page.cleanup();
    }
    await pdf.destroy();
    return { pages: total, text: parts.join("\n"), textChars: Math.round((chars / Math.max(count, 1)) * total) };
  } catch (e) {
    console.error("PDF illisible :", e?.message ?? e);
    return null;
  }
}

/** Fichier du dépôt privé, ou ancienne adresse publique de notre propre stockage (jamais un site externe). */
async function loadFile(value: string | null): Promise<Uint8Array | null> {
  if (!value) return null;
  let bucket = "submissions", path = value;
  if (/^https?:/i.test(value)) {
    const prefix = `${SUPABASE_URL}/storage/v1/object/public/`;
    if (!value.startsWith(prefix)) return null;
    const rest = decodeURIComponent(value.slice(prefix.length).split("?")[0]);
    bucket = rest.slice(0, rest.indexOf("/"));
    path = rest.slice(rest.indexOf("/") + 1);
  }
  const { data, error } = await admin.storage.from(bucket).download(path);
  return error || !data ? null : new Uint8Array(await data.arrayBuffer());
}

async function aiReview(sub, pages: number, pdfBase64: string | null, text: string) {
  const fiche =
    `Fiche remplie par l'étudiant :\nTitre : ${sub.title}\nÉtudiant : ${sub.student_name}\nUniversité : ${sub.university}\n` +
    `Faculté : ${sub.faculty}\nAnnée académique : ${sub.academic_year}\nType déclaré : ${sub.category}\nRésumé : ${sub.description || "—"}\n\n` +
    `Le fichier PDF compte ${pages} pages. Contrôle le document.`;
  const parts = pdfBase64
    ? [{ inlineData: { mimeType: "application/pdf", data: pdfBase64 } }, { text: fiche }]
    : [{ text: `${fiche}\n\nLe fichier est trop lourd pour être joint. Extraits (début, puis fin) :\n\n${text.slice(0, 45000)}\n[…]\n${text.slice(-20000)}` }];
  return await generateJson(STUDENT_AI_SYSTEM, parts, STUDENT_AI_SCHEMA);
}

/** Contrôle un dépôt sans rien enregistrer. */
export async function checkSubmission(sub) {
  const bytes = await loadFile(sub.file_url);
  if (!bytes) return null;
  const coverBytes = await loadFile(sub.cover_url);
  const sha = await sha256Hex(bytes);
  const pdfBase64 = bytes.length <= INLINE_PDF_MAX ? toBase64(bytes) : null;
  const read = await readPdf(bytes);

  const checks = fileChecks({
    category: sub.category, academicYear: sub.academic_year, description: sub.description,
    realPages: read?.pages ?? null, textChars: read?.textChars ?? 0,
    coverPresent: !!sub.cover_url, cover: coverBytes ? imageSize(coverBytes) : null,
  });

  // Fiche déjà créée pour CE dépôt (s'il est approuvé) : à ne pas compter comme un doublon.
  const source = String(sub.file_url).split("/").pop() ?? "";
  const { data: pubs } = await admin.from("publications").select("id, title, author, file_url");
  const own = sub.status === "approved"
    ? (pubs ?? []).find((p) => p.file_url && (p.file_url.includes(sub.id) || decodeURIComponent(p.file_url).endsWith(source)))
    : null;

  const t = normalizeTitle(sub.title);
  const sameTitle = (pubs ?? []).find((p) => p.id !== own?.id && normalizeTitle(p.title) === t);
  if (sameTitle) checks.push({ id: "same_title", level: "blocking", label: "Ce titre existe déjà dans la bibliothèque", detail: `« ${sameTitle.title.trim()} », ${sameTitle.author ?? "auteur inconnu"}. Vérifiez qu'il ne s'agit pas du même document.` });
  const { data: others } = await admin.from("submissions").select("id, title, student_name, status").neq("id", sub.id).neq("status", "rejected");
  const twin = (others ?? []).find((o) => normalizeTitle(o.title) === t);
  if (twin && !sameTitle) checks.push({ id: "same_deposit", level: "warning", label: "Un autre dépôt porte le même titre", detail: `Déposé par ${twin.student_name.trim()}.` });
  const { data: sameFile } = await admin.from("student_submission_reviews").select("submission_id").eq("pdf_sha256", sha).neq("submission_id", sub.id).limit(1);
  if (sameFile?.length) checks.push({ id: "same_file", level: "blocking", label: "Ce fichier a déjà été déposé", detail: "Le même PDF figure dans un autre dépôt." });

  let similar = [];
  const hashes = fingerprint(read?.text ?? "");
  if (hashes.length >= 30) {
    const { data: matches, error } = await admin.rpc("kmg_fingerprint_matches", {
      p_hashes: hashes, p_exclude_submission: null, p_exclude_user: null, p_exclude_publication: own?.id ?? null, p_min: 0.05,
    });
    if (error) {
      console.error("Comparaison :", error.message);
      checks.push({ id: "copy", level: "warning", label: "La recherche de passages copiés n'a pas pu être faite" });
    } else {
      similar = (matches ?? []).map((m) => ({ type: m.source_type, id: m.source_id, title: m.title, share: Math.round(m.containment * 100) / 100 }));
      const top = similar[0];
      const pct = top ? `Environ ${Math.round(top.share * 100)} % du texte se retrouve dans « ${top.title} ».` : "";
      checks.push(top && top.share >= RULES.copyBlock
        ? { id: "copy", level: "blocking", label: "Texte repris d'un ouvrage de la bibliothèque", detail: pct }
        : top && top.share >= RULES.copyWarn
          ? { id: "copy", level: "warning", label: "Passages communs avec un ouvrage de la bibliothèque", detail: `${pct} Citations à vérifier.` }
          : { id: "copy", level: "ok", label: "Aucune reprise importante d'un ouvrage de la bibliothèque" });
    }
  }

  let ai = null;
  if (read && (pdfBase64 || read.text.trim().length > 500)) {
    try {
      ai = await aiReview(sub, read.pages, pdfBase64, read.text);
      checks.push(...aiChecks(ai, sub, !!pdfBase64));
    } catch (e) {
      console.error("IA :", e?.message ?? e);
      checks.push({ id: "ai_unavailable", level: "warning", label: "Lecture par l'IA indisponible pour le moment", detail: e instanceof GeminiError && e.status === 402 ? "Quota du service IA atteint. Ouvrez le PDF pour vérifier vous-même qu'il est entier." : "Le document n'a pas été lu : relancez la vérification dans quelques minutes." });
    }
  } else if (read) {
    checks.push({ id: "ai_unavailable", level: "warning", label: "Document trop lourd pour être lu par l'IA", detail: "Ouvrez le PDF pour vérifier vous-même qu'il est entier." });
  }
  return { pdf_sha256: sha, ...verdictOf(checks), real_page_count: read?.pages ?? null, checks, ai, similar_works: similar };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Méthode non autorisée." }, 405);
  const userId = await adminId(req);
  if (!userId) return json({ error: "Réservé à l'administration." }, 403);

  const id = (await req.json().catch(() => null))?.submission_id;
  if (!UUID_RE.test(id ?? "")) return json({ error: "Identifiant invalide." }, 400);
  const { data: sub } = await admin.from("submissions").select("*").eq("id", id).maybeSingle();
  if (!sub) return json({ error: "Dépôt introuvable." }, 404);

  const report = await checkSubmission(sub);
  if (!report) return json({ error: "Le fichier PDF de ce dépôt est introuvable." }, 422);
  const { data: saved, error } = await admin.from("student_submission_reviews")
    .insert({ submission_id: sub.id, requested_by: userId, ...report }).select().single();
  if (error) {
    console.error("Enregistrement :", error.message);
    return json({ error: "Le rapport n'a pas pu être enregistré." }, 500);
  }
  return json(saved);
});
