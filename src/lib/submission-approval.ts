import { supabase } from "@/integrations/supabase/client";
import type { Submission } from "@/hooks/useSubmissions";

/** Message affichable tel quel à l'administrateur. */
export class ApprovalError extends Error {}

const isStoragePath = (value: string) => !/^https?:\/\//i.test(value);

/** Nom de fichier sans accents, espaces ni caractères spéciaux (adresse publique propre). */
export function safeFileName(path: string): string {
  const name = path.split("/").pop() ?? "";
  const dot = name.lastIndexOf(".");
  const base = dot > 0 ? name.slice(0, dot) : name;
  const ext = dot > 0 ? name.slice(dot + 1).toLowerCase().replace(/[^a-z0-9]/g, "") : "pdf";
  const clean = base.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80);
  return `${clean || "document"}.${ext || "pdf"}`;
}

const alreadyExists = (e: unknown) => {
  const err = e as { message?: string; statusCode?: string | number; status?: number } | null;
  return /already exists|duplicate/i.test(err?.message ?? "") || String(err?.statusCode ?? err?.status ?? "") === "409";
};

/**
 * Copie un fichier du dépôt privé vers la bibliothèque publique, directement sur le serveur
 * (le PDF ne passe plus par la tablette). `dest` est fixe pour un dépôt donné : un nouvel essai
 * retrouve la copie déjà faite au lieu d'en créer une autre.
 */
async function copyToPublic(source: string, dest: string, fallbackType?: string): Promise<string> {
  const target = supabase.storage.from("publications");
  const publicUrl = target.getPublicUrl(dest).data.publicUrl;

  const { error } = await supabase.storage.from("submissions").copy(source, dest, { destinationBucket: "publications" });
  if (!error || alreadyExists(error)) return publicUrl;

  // Secours : passage par l'appareil si la copie directe est refusée.
  console.warn("Copie directe impossible, envoi par l'appareil :", error.message);
  const { data, error: downloadError } = await supabase.storage.from("submissions").download(source);
  if (downloadError || !data) throw new ApprovalError("Le fichier du dépôt n'a pas pu être lu. Vérifiez la connexion et réessayez.");
  const { error: uploadError } = await target.upload(dest, data, {
    contentType: data.type || fallbackType, upsert: false, cacheControl: "31536000",
  });
  if (uploadError && !alreadyExists(uploadError)) throw new ApprovalError("Le fichier n'a pas pu être copié. Vérifiez la connexion et réessayez.");
  return publicUrl;
}

/** Change le statut seulement si le dépôt est encore en attente. Renvoie false s'il a déjà été traité. */
async function claim(id: string, status: "approved" | "rejected", note: string): Promise<boolean> {
  const { data, error } = await supabase.from("submissions")
    .update({ status, admin_note: note.trim() || null } as never)
    .eq("id", id).eq("status", "pending").select("id");
  if (error) throw new ApprovalError("La décision n'a pas pu être enregistrée. Vérifiez la connexion et réessayez.");
  return (data ?? []).length > 0;
}

const ALREADY_DONE = "Ce dépôt a déjà été traité. La liste vient d'être actualisée.";

export async function rejectSubmission(sub: Submission, note: string): Promise<void> {
  if (!(await claim(sub.id, "rejected", note))) throw new ApprovalError(ALREADY_DONE);
}

/** Copie les fichiers, approuve le dépôt, puis crée UNE seule fiche au catalogue. */
export async function approveSubmission(sub: Submission, note: string): Promise<void> {
  if (!sub.file_url) throw new ApprovalError("Ce dépôt ne contient pas de fichier : il ne peut pas être publié.");

  const fileUrl = isStoragePath(sub.file_url)
    ? await copyToPublic(sub.file_url, `approved/${sub.id}-${safeFileName(sub.file_url)}`, "application/pdf")
    : sub.file_url;
  const coverUrl = !sub.cover_url ? null : isStoragePath(sub.cover_url)
    ? await copyToPublic(sub.cover_url, `covers/${sub.id}-${safeFileName(sub.cover_url)}`)
    : sub.cover_url;

  if (!(await claim(sub.id, "approved", note))) throw new ApprovalError(ALREADY_DONE);

  const { error } = await supabase.from("publications").insert({
    cover_image_url: coverUrl,
    title: sub.title.trim(),
    author: sub.student_name.trim(),
    description: sub.description || `${sub.university} — ${sub.faculty} (${sub.academic_year})`,
    category: sub.category as "memoire" | "tfc" | "article",
    file_url: fileUrl,
    is_published: true,
  });
  if (error) {
    // Pas de fiche créée : le dépôt redevient « en attente » pour pouvoir réessayer.
    await supabase.from("submissions").update({ status: "pending" } as never).eq("id", sub.id);
    throw new ApprovalError("La fiche n'a pas pu être créée au catalogue. Le dépôt reste en attente : réessayez.");
  }
}
