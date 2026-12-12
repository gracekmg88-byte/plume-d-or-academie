// « Citer ce document » : références prêtes à copier pour un livre, un mémoire, un TFC ou un article
// de la bibliothèque, aux formats les plus demandés (APA 7, ISO 690, MLA 9, BibTeX).
//
// Le nom de l'auteur est repris tel qu'il figure sur la fiche (pas d'inversion automatique
// « Nom, Prénom » : les noms congolais avec postnom seraient mal découpés). L'année est celle de
// la mise en ligne dans la bibliothèque (les fiches n'ont pas d'année de soutenance).

export type CitationFormat = "apa" | "iso690" | "mla" | "bibtex";

export interface CitationInput {
  title: string;
  author: string | null;
  category: string;
  /** Date de mise en ligne de la fiche (ISO). */
  createdAt: string;
  /** Adresse officielle de la fiche. */
  url: string;
  /** Numéro KMG (ex. KMG-MEM-2026-001), si la publication en a un. */
  publicationNumber?: string | null;
  /** Date de consultation (aujourd'hui par défaut). */
  accessed?: Date;
}

export interface Citation {
  /** Texte brut à copier. */
  text: string;
  /** Partie à mettre en italique dans l'affichage (titre), si le format le prévoit. */
  italic?: string;
}

const PUBLISHER = "KMG Bibliothèque";
const MONTHS_FR = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
const MONTHS_EN = ["Jan.", "Feb.", "Mar.", "Apr.", "May", "June", "July", "Aug.", "Sept.", "Oct.", "Nov.", "Dec."];

function tidy(s: string | null | undefined): string {
  return (s ?? "").replace(/\s+/g, " ").trim();
}

/** Ajoute un point final sauf si le texte se termine déjà par une ponctuation. */
function dot(s: string): string {
  return /[.!?…»"]$/.test(s) ? s : `${s}.`;
}

function docType(category: string): string {
  switch (category) {
    case "memoire": return "Mémoire";
    case "tfc": return "Travail de fin de cycle";
    case "article": return "Article scientifique";
    case "livre": return "Livre numérique";
    default: return "Document";
  }
}

function yearOf(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "s.d." : String(d.getUTCFullYear());
}

function frDate(d: Date): string {
  return `${d.getDate()} ${MONTHS_FR[d.getMonth()]} ${d.getFullYear()}`;
}

function bibKey(author: string, year: string, title: string): string {
  const strip = (s: string) => s.normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9]/g, "");
  const a = strip(author.split(/\s+/)[0] || "kmg").toLowerCase() || "kmg";
  const w = strip(title.split(/\s+/).find((x) => x.length > 3) || title).toLowerCase().slice(0, 20) || "doc";
  return `${a}${year.replace(/\D/g, "") || "sd"}${w}`;
}

function bibEscape(s: string): string {
  return s.replace(/([{}&%$#_])/g, "\\$1");
}

export function buildCitation(format: CitationFormat, i: CitationInput): Citation {
  const title = tidy(i.title);
  const author = tidy(i.author) || PUBLISHER;
  const year = yearOf(i.createdAt);
  const type = docType(i.category);
  const accessed = i.accessed ?? new Date();
  const number = tidy(i.publicationNumber);
  const isBook = i.category === "livre";

  switch (format) {
    case "apa": {
      // Auteur. (Année). Titre [Type]. Éditeur. URL
      const t = isBook ? title : `${title} [${type}]`;
      return { text: `${dot(author)} (${year}). ${dot(t)} ${PUBLISHER}. ${i.url}`, italic: title };
    }
    case "iso690": {
      // AUTEUR. Titre [en ligne]. Type. Éditeur, année. Disponible sur : URL (consulté le …).
      const parts = [
        `${dot(author.toUpperCase())} ${title} [en ligne].`,
        isBook ? "" : `${type}.`,
        `${PUBLISHER}, ${year}.`,
        number ? `N° ${number}.` : "",
        `Disponible sur : ${i.url} (consulté le ${frDate(accessed)}).`,
      ];
      return { text: parts.filter(Boolean).join(" "), italic: title };
    }
    case "mla": {
      // Auteur. Titre. Type, Éditeur, Année. URL. Accessed jour mois année.
      const acc = `${accessed.getDate()} ${MONTHS_EN[accessed.getMonth()]} ${accessed.getFullYear()}`;
      const host = i.url.replace(/^https?:\/\//, "");
      const mid = isBook ? `${PUBLISHER}, ${year}` : `${type}, ${PUBLISHER}, ${year}`;
      return { text: `${dot(author)} ${dot(title)} ${mid}, ${host}. Accessed ${acc}.`, italic: title };
    }
    case "bibtex": {
      const entry = isBook ? "book" : i.category === "article" ? "article" : i.category === "memoire" || i.category === "tfc" ? "thesis" : "misc";
      const fields: [string, string][] = [
        ["author", author],
        ["title", title],
        ["year", year],
        [isBook ? "publisher" : entry === "article" ? "journal" : "institution", PUBLISHER],
        ...(entry === "thesis" ? [["type", type] as [string, string]] : []),
        ...(number ? [["number", number] as [string, string]] : []),
        ["url", i.url],
        // Date locale (toISOString passerait en UTC : un jour de moins juste après minuit à Kinshasa).
        ["urldate", `${accessed.getFullYear()}-${String(accessed.getMonth() + 1).padStart(2, "0")}-${String(accessed.getDate()).padStart(2, "0")}`],
      ];
      const body = fields.map(([k, v]) => `  ${k} = {${k === "url" ? v : bibEscape(v)}}`).join(",\n");
      return { text: `@${entry}{${bibKey(author, year, title)},\n${body}\n}` };
    }
  }
}

export const CITATION_FORMATS: { id: CitationFormat; label: string }[] = [
  { id: "apa", label: "APA 7" },
  { id: "iso690", label: "ISO 690" },
  { id: "mla", label: "MLA 9" },
  { id: "bibtex", label: "BibTeX" },
];
