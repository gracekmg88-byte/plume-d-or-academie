// @ts-nocheck
// Aperçu gratuit d'un ouvrage Premium : PDF des premières pages (10, ou la moitié d'un ouvrage court).
//
// Appelé par la base (clé de service) quand un ouvrage devient Premium ou que son fichier change,
// ou par un administrateur. Le PDF complet (bucket privé premium-files) n'est jamais exposé :
// l'aperçu est un fichier séparé, <id>.pdf, dans le bucket PUBLIC « previews » (lisible par tous,
// pour que le lecteur l'ouvre dès le clic). Une copie reste dans premium-files/previews/.
import { createClient } from "npm:@supabase/supabase-js@2";
import { PDFDocument } from "https://esm.sh/pdf-lib@1.17.1";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const PREVIEW_PAGES = 10;

/** Nombre de pages de l'aperçu : 10, sans dépasser la moitié de l'ouvrage. */
export function previewPageCount(total: number): number {
  return Math.max(0, Math.min(PREVIEW_PAGES, Math.floor(total / 2)));
}

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });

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

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "Méthode non autorisée" }, 405);
  const auth = req.headers.get("Authorization") ?? "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  const admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });

  if (!(await isServiceKey(token))) {
    const { data, error } = await createClient(SUPABASE_URL, ANON_KEY).auth.getUser(token);
    if (error || !data?.user) return json({ error: "Non authentifié" }, 401);
    const { data: role } = await admin.from("user_roles").select("role").eq("user_id", data.user.id).eq("role", "admin").maybeSingle();
    if (!role) return json({ error: "Accès réservé aux administrateurs" }, 403);
  }

  const body = await req.json().catch(() => ({}));
  const id = body?.publication_id;
  if (!UUID_RE.test(id ?? "")) return json({ error: "publication_id invalide" }, 400);

  const { data: pub } = await admin.from("publications").select("id, access_level, premium_file_path").eq("id", id).maybeSingle();
  if (!pub?.premium_file_path || pub.access_level !== "premium") return json({ error: "Ouvrage non Premium" }, 400);

  try {
    const { data: file, error: dlErr } = await admin.storage.from("premium-files").download(pub.premium_file_path);
    if (dlErr || !file) throw dlErr ?? new Error("Fichier introuvable");
    const src = await PDFDocument.load(new Uint8Array(await file.arrayBuffer()), { ignoreEncryption: true, updateMetadata: false });
    const total = src.getPageCount();
    const n = previewPageCount(total);
    if (n < 1) {
      await admin.from("publications").update({ preview_file_path: null, preview_pages: null, preview_url: null }).eq("id", id);
      return json({ ok: true, preview_pages: 0, total });
    }
    const out = await PDFDocument.create();
    const pages = await out.copyPages(src, Array.from({ length: n }, (_, i) => i));
    pages.forEach((p) => out.addPage(p));
    out.setTitle(`Aperçu — ${src.getTitle() ?? ""}`.trim());
    const bytes = await out.save();
    const path = `previews/${id}.pdf`;
    const { error: upErr } = await admin.storage.from("premium-files").upload(path, bytes, { contentType: "application/pdf", upsert: true });
    if (upErr) throw upErr;
    const { error: pubUpErr } = await admin.storage.from("previews").upload(`${id}.pdf`, bytes, {
      contentType: "application/pdf", upsert: true, cacheControl: "31536000",
    });
    if (pubUpErr) throw pubUpErr;
    // ?v= : nouvelle adresse à chaque aperçu refait (le navigateur garde l'aperçu 1 an).
    const previewUrl = `${admin.storage.from("previews").getPublicUrl(`${id}.pdf`).data.publicUrl}?v=${Date.now()}`;
    await admin.from("publications").update({ preview_file_path: path, preview_pages: n, preview_total_pages: total, preview_url: previewUrl }).eq("id", id);
    return json({ ok: true, preview_pages: n, total, size: bytes.length });
  } catch (e) {
    console.error("make-preview", id, e?.message ?? e);
    return json({ error: "Aperçu impossible : " + (e?.message ?? "erreur") }, 500);
  }
});
