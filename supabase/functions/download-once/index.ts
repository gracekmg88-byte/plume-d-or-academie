// @ts-nocheck
// Lien de téléchargement à usage unique (créé par un administrateur, table download_links).
//
// POST { token } : marque le lien comme utilisé — une seule fois, par une mise à jour atomique —
// puis renvoie un lien temporaire (2 min) qui télécharge le PDF. Un lien déjà utilisé, révoqué
// ou expiré est refusé. Si le PDF est introuvable, le lien n'est pas « brûlé ».
// L'ouverture de la page /telecharger/<token> (aperçus WhatsApp, Gmail…) n'appelle PAS cette
// fonction : seul le bouton « Télécharger » le fait.
import { createClient } from "npm:@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const SIGNED_SECONDS = 120;
const TOKEN_RE = /^[0-9a-f]{64}$/;
const PUBLIC_PREFIX = "/storage/v1/object/public/publications/";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" } });

/** Nom de fichier lisible et sûr : « Titre de l'ouvrage.pdf ». */
export function pdfFileName(title: string | null | undefined): string {
  const base = (title ?? "document")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Za-z0-9 _.,'()-]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 100);
  return `${base || "document"}.pdf`;
}

/** Emplacement du PDF : bucket privé premium-files, ou bucket public publications. */
export function fileLocation(pub: { premium_file_path?: string | null; file_url?: string | null }): { bucket: string; path: string } | null {
  if (pub.premium_file_path) return { bucket: "premium-files", path: pub.premium_file_path };
  if (!pub.file_url) return null;
  try {
    const u = new URL(pub.file_url);
    const i = u.pathname.indexOf(PUBLIC_PREFIX);
    if (i < 0) return null;
    return { bucket: "publications", path: decodeURIComponent(u.pathname.slice(i + PUBLIC_PREFIX.length)) };
  } catch {
    return null;
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Méthode non autorisée" }, 405);

  const body = await req.json().catch(() => ({}));
  const token = typeof body?.token === "string" ? body.token.trim().toLowerCase() : "";
  if (!TOKEN_RE.test(token)) return json({ error: "Lien invalide.", code: "invalid" }, 400);

  const admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });
  try {
    // Consommation atomique : une seule requête concurrente peut réussir.
    const { data: used, error: useErr } = await admin
      .from("download_links")
      .update({ used_at: new Date().toISOString(), used_user_agent: (req.headers.get("user-agent") ?? "").slice(0, 300) })
      .eq("token", token)
      .is("used_at", null)
      .is("revoked_at", null)
      .gt("expires_at", new Date().toISOString())
      .select("id, publication_id");
    if (useErr) throw useErr;

    if (!used?.length) {
      const { data: link } = await admin.from("download_links").select("used_at, revoked_at, expires_at").eq("token", token).maybeSingle();
      if (!link) return json({ error: "Ce lien n'existe pas.", code: "invalid" }, 404);
      if (link.revoked_at) return json({ error: "Ce lien a été désactivé.", code: "revoked" }, 410);
      if (link.used_at) return json({ error: "Ce lien a déjà été utilisé.", code: "used" }, 410);
      return json({ error: "Ce lien a expiré.", code: "expired" }, 410);
    }

    const linkId = used[0].id;
    const release = () => admin.from("download_links").update({ used_at: null, used_user_agent: null }).eq("id", linkId);

    const { data: pub } = await admin
      .from("publications")
      .select("id, title, file_url, premium_file_path, downloads_count")
      .eq("id", used[0].publication_id)
      .maybeSingle();
    const loc = pub ? fileLocation(pub) : null;
    if (!loc) {
      await release();
      return json({ error: "Le document est introuvable.", code: "missing" }, 404);
    }

    const fileName = pdfFileName(pub.title);
    const { data: signed, error: signErr } = await admin.storage
      .from(loc.bucket)
      .createSignedUrl(loc.path, SIGNED_SECONDS, { download: fileName });
    if (signErr || !signed?.signedUrl) {
      await release();
      throw signErr ?? new Error("Lien signé impossible");
    }

    await admin.from("publications").update({ downloads_count: (pub.downloads_count ?? 0) + 1 }).eq("id", pub.id);
    return json({ url: signed.signedUrl, file_name: fileName, title: pub.title });
  } catch (e) {
    console.error("download-once", e?.message ?? e);
    return json({ error: "Erreur serveur, réessayez dans un instant.", code: "error" }, 500);
  }
});
