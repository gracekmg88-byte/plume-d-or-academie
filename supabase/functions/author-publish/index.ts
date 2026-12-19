// @ts-nocheck
// Admin : publie (ou dépublie) dans le catalogue un ouvrage soumis depuis l'Espace Auteur.
//
//  • publish   : l'ouvrage doit être « Approuvé ». Le PDF est copié dans le bucket privé
//                « premium-files » (lecture réservée aux abonnés, comme les autres livres Premium),
//                la couverture dans le bucket public « publications ». La fiche du catalogue est
//                créée (ou mise à jour si l'ouvrage a déjà été publié puis dépublié), rattachée à
//                l'auteur et marquée « programme auteurs » (ses pages lues comptent pour la
//                rémunération). Puis la fiche est rendue visible : comme pour toute nouvelle
//                publication, les lecteurs reçoivent la notification habituelle.
//  • unpublish : la fiche est masquée du catalogue et l'ouvrage revient à « Approuvé ».
//
// Un administrateur ne peut pas publier son propre ouvrage. Chaque action est inscrite au journal.
import { createClient } from "npm:@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { ...cors, "Content-Type": "application/json" } });

// Même calcul que src/lib/slug.ts (adresse /auteur/<slug>).
function slugify(input: string): string {
  return (input || "")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/['’`"]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80) || "publication";
}

async function copyObject(admin, fromBucket: string, fromPath: string, toBucket: string, toPath: string, contentType: string) {
  const { data: blob, error: dlErr } = await admin.storage.from(fromBucket).download(fromPath);
  if (dlErr || !blob) throw new Error(`Lecture impossible (${fromPath}) : ${dlErr?.message ?? "fichier vide"}`);
  const { error: upErr } = await admin.storage.from(toBucket).upload(toPath, blob, {
    contentType,
    upsert: true,
    cacheControl: toBucket === "publications" ? "31536000" : "3600",
  });
  if (upErr) throw new Error(`Écriture impossible (${toBucket}/${toPath}) : ${upErr.message}`);
}

function extOf(path: string, fallback: string) {
  const m = /\.([a-z0-9]{2,5})$/i.exec(path || "");
  return m ? m[1].toLowerCase() : fallback;
}

const IMAGE_TYPES: Record<string, string> = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp" };

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Méthode non autorisée" }, 405);

  try {
    const auth = req.headers.get("Authorization") ?? "";
    const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
    const { data: userData } = token ? await createClient(SUPABASE_URL, ANON_KEY).auth.getUser(token) : { data: null };
    const userId = userData?.user?.id;
    if (!userId) return json({ error: "Non authentifié" }, 401);

    const admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });
    const { data: role } = await admin.from("user_roles").select("role").eq("user_id", userId).eq("role", "admin").maybeSingle();
    if (!role) return json({ error: "Réservé aux administrateurs" }, 403);

    const body = await req.json().catch(() => ({}));
    const submissionId = body?.submission_id;
    const action = body?.action;
    if (typeof submissionId !== "string" || !UUID_RE.test(submissionId)) return json({ error: "submission_id invalide" }, 400);
    if (action !== "publish" && action !== "unpublish") return json({ error: "action doit valoir publish ou unpublish" }, 400);

    const { data: sub, error: subErr } = await admin
      .from("author_submissions")
      .select("*, author_profiles!inner(id, user_id, pen_name, biography, author_id)")
      .eq("id", submissionId)
      .maybeSingle();
    if (subErr) throw subErr;
    if (!sub) return json({ error: "Ouvrage introuvable" }, 404);
    if (sub.user_id && sub.user_id === userId) {
      return json({ error: "Un administrateur ne peut pas publier son propre ouvrage." }, 403);
    }

    // ---------------------------------------------------------------- dépublier
    if (action === "unpublish") {
      if (sub.status !== "published" || !sub.publication_id) return json({ error: "Cet ouvrage n'est pas publié." }, 409);
      const { error: e1 } = await admin.from("publications").update({ is_published: false }).eq("id", sub.publication_id);
      if (e1) throw e1;
      const { error: e2 } = await admin.from("author_submissions").update({ status: "approved" }).eq("id", sub.id);
      if (e2) throw e2;
      await admin.from("audit_log").insert({
        user_id: userId, action: "author_unpublish", table_name: "author_submissions", record_id: sub.id,
        new_value: JSON.stringify({ publication_id: sub.publication_id }),
      });
      return json({ success: true, status: "approved", publication_id: sub.publication_id });
    }

    // ---------------------------------------------------------------- publier
    if (sub.status !== "approved") return json({ error: "L'ouvrage doit d'abord être approuvé." }, 409);
    // Vérifié aussi par la base ; ici, avant toute copie de fichier.
    if (!sub.published_at) {
      const { data: fee, error: feeErr } = await admin.from("author_publication_fees").select("status").eq("submission_id", sub.id).maybeSingle();
      if (feeErr) throw feeErr;
      if (!["paid", "waived"].includes(fee?.status)) return json({ error: "Les frais de publication ne sont pas encore payés." }, 409);
    }
    if (!sub.pdf_path || !sub.cover_path) return json({ error: "Fichiers de l'ouvrage manquants." }, 409);

    const stamp = Date.now();
    const pdfDest = `files/auteur-${sub.id}-v${sub.version}.pdf`;
    const coverExt = extOf(sub.cover_path, "jpg");
    const coverDest = `covers/auteur-${sub.id}-v${sub.version}-${stamp}.${coverExt}`;
    await copyObject(admin, "author-submissions", sub.pdf_path, "premium-files", pdfDest, "application/pdf");
    await copyObject(admin, "author-submissions", sub.cover_path, "publications", coverDest, IMAGE_TYPES[coverExt] ?? "image/jpeg");
    const coverUrl = admin.storage.from("publications").getPublicUrl(coverDest).data.publicUrl;

    // Fiche publique de l'auteur (/auteur/<slug>) : créée si absente, jamais écrasée.
    const profile = sub.author_profiles;
    let authorId = profile.author_id;
    const slug = slugify(sub.author_name);
    const { data: existingAuthor } = await admin.from("authors").select("id, biography").eq("slug", slug).maybeSingle();
    if (existingAuthor) {
      authorId = existingAuthor.id;
      if (!existingAuthor.biography && (sub.author_bio || profile.biography)) {
        await admin.from("authors").update({ biography: sub.author_bio || profile.biography, updated_by: userId }).eq("id", existingAuthor.id);
      }
    } else {
      const { data: created, error: aErr } = await admin.from("authors")
        .insert({ slug, name: sub.author_name, biography: sub.author_bio || profile.biography || null, updated_by: userId })
        .select("id").single();
      if (aErr) throw aErr;
      authorId = created.id;
    }
    if (authorId && authorId !== profile.author_id) {
      await admin.from("author_profiles").update({ author_id: authorId }).eq("id", profile.id);
    }

    const title = sub.subtitle ? `${sub.title} — ${sub.subtitle}` : sub.title;
    const fields = {
      title,
      author: sub.author_name,
      description: sub.summary,
      category: sub.category,
      cover_image_url: coverUrl,
      file_url: null,
      premium_file_path: pdfDest,
      access_level: "premium",
      allow_download: false,
      author_profile_id: profile.id,
      source_submission_id: sub.id,
      page_count: sub.page_count,
      royalty_eligible: true,
    };

    let publicationId = sub.publication_id;
    let previous = null;
    if (publicationId) {
      const { data: prev } = await admin.from("publications").select("premium_file_path, cover_image_url").eq("id", publicationId).maybeSingle();
      previous = prev;
      const { error } = await admin.from("publications").update(fields).eq("id", publicationId);
      if (error) throw error;
    } else {
      // Créée masquée, rattachée à l'ouvrage, puis rendue visible en dernier.
      const { data: created, error } = await admin.from("publications").insert({ ...fields, is_published: false }).select("id").single();
      if (error) throw error;
      publicationId = created.id;
    }

    const { error: sErr } = await admin.from("author_submissions")
      .update({ status: "published", publication_id: publicationId })
      .eq("id", sub.id);
    if (sErr) throw sErr;

    const { error: pErr } = await admin.from("publications").update({ is_published: true }).eq("id", publicationId);
    if (pErr) throw pErr;

    // Ancien PDF Premium remplacé par une nouvelle version : supprimé après la mise à jour réussie.
    if (previous?.premium_file_path && previous.premium_file_path !== pdfDest) {
      await admin.storage.from("premium-files").remove([previous.premium_file_path]);
    }

    await admin.from("audit_log").insert({
      user_id: userId, action: "author_publish", table_name: "author_submissions", record_id: sub.id,
      new_value: JSON.stringify({ publication_id: publicationId, version: sub.version, pdf: pdfDest, cover: coverDest }),
    });

    return json({ success: true, status: "published", publication_id: publicationId });
  } catch (e) {
    console.error("author-publish", e);
    return json({ error: e instanceof Error ? e.message : "Erreur serveur" }, 500);
  }
});
