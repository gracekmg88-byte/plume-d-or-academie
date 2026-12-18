/** Export texte des notes et signets d'un lecteur, avec la référence de l'ouvrage (pour un mémoire, un TFC…). */

export interface ExportedWork {
  title: string;
  author?: string | null;
  year?: number | null;
  url?: string | null;
}

export interface ExportedAnnotation {
  kind?: string | null;
  page_number: number;
  content: string;
  created_at?: string | null;
}

/** Référence courte de l'ouvrage : « Auteur, Titre (année). KMG Bibliothèque. URL ». */
export function workReference(work: ExportedWork): string {
  const parts: string[] = [];
  const author = work.author?.trim();
  const head = author ? `${author}, ${work.title.trim()}` : work.title.trim();
  parts.push(work.year ? `${head} (${work.year}).` : `${head}.`);
  parts.push("KMG Bibliothèque.");
  if (work.url) parts.push(work.url);
  return parts.join(" ");
}

/** Bloc texte d'un ouvrage : référence, signets, puis notes triées par page. */
export function buildWorkNotesText(work: ExportedWork, annotations: ExportedAnnotation[]): string {
  const bookmarks = annotations
    .filter((a) => a.kind === "bookmark")
    .map((a) => a.page_number)
    .sort((a, b) => a - b);
  const notes = annotations
    .filter((a) => a.kind !== "bookmark" && a.content.trim())
    .sort((a, b) => a.page_number - b.page_number || (a.created_at ?? "").localeCompare(b.created_at ?? ""));

  const lines: string[] = [work.title.trim(), workReference(work), ""];
  if (bookmarks.length) {
    lines.push(`Signets : ${bookmarks.map((p) => `p. ${p}`).join(", ")}`, "");
  }
  if (notes.length) {
    lines.push(`Notes (${notes.length}) :`);
    for (const n of notes) {
      const body = n.content.trim().replace(/\r\n?/g, "\n").split("\n").join("\n    ");
      lines.push(`- p. ${n.page_number} : ${body}`);
    }
  } else {
    lines.push("Aucune note.");
  }
  return lines.join("\n");
}

/** Plusieurs ouvrages à la suite (page « Mes notes »). */
export function buildAllNotesText(works: { work: ExportedWork; annotations: ExportedAnnotation[] }[], now = new Date()): string {
  const date = now.toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
  const header = `Mes notes — KMG Bibliothèque (export du ${date})`;
  const blocks = works.map(({ work, annotations }) => buildWorkNotesText(work, annotations));
  return [header, "=".repeat(header.length), "", blocks.join("\n\n" + "-".repeat(40) + "\n\n")].join("\n");
}

/** Nom de fichier sûr : « notes-titre-de-l-ouvrage.txt ». */
export function notesFileName(title: string): string {
  const slug = title
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return `notes-${slug || "kmg"}.txt`;
}
