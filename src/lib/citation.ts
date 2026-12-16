// « Citer ce document » : références prêtes à copier pour un livre, un mémoire, un TFC ou un article
// de la bibliothèque, aux formats les plus demandés (APA 7, ISO 690, MLA 9, BibTeX), et notice
// exportable pour les logiciels de bibliographie (RIS : Zotero, Mendeley, EndNote) et les catalogues
// (Dublin Core XML).
//
// Le nom de l'auteur est repris tel qu'il figure sur la fiche (pas d'inversion automatique
// « Nom, Prénom » : les noms congolais avec postnom seraient mal découpés). L'année est celle
// d'édition ou de soutenance saisie dans le catalogage, sinon celle de la mise en ligne.
import { buildDublinCoreXml, catalogSubjects, DEFAULT_PUBLISHER, languageLabel, type CatalogFields } from "./catalog";

export type CitationFormat = "apa" | "iso690" | "mla" | "bibtex" | "ris" | "dc";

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
  /** Catalogage (facultatif) : année, éditeur, lieu, ISBN, université, directeur, langue, sujets. */
  catalog?: CatalogFields & { isbn?: string | null };
  /** Résumé ou présentation (notice RIS / Dublin Core seulement). */
  abstract?: string | null;
}

export interface Citation {
  /** Texte brut à copier. */
  text: string;
  /** Partie à mettre en italique dans l'affichage (titre), si le format le prévoit. */
  italic?: string;
}

const PUBLISHER = DEFAULT_PUBLISHER;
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
  const cat = i.catalog ?? {};
  const year = cat.publication_year ? String(cat.publication_year) : yearOf(i.createdAt);
  const type = docType(i.category);
  const accessed = i.accessed ?? new Date();
  const number = tidy(i.publicationNumber);
  const isBook = i.category === "livre";
  const isThesis = i.category === "memoire" || i.category === "tfc";
  // Éditeur saisi (livres) ; université pour un mémoire, un TFC ou un article.
  const publisher = tidy(cat.publisher) || PUBLISHER;
  const institution = tidy(cat.institution);
  const place = tidy(cat.publication_place);
  const isbn = tidy(cat.isbn);
  // « Mémoire, Université de Kinshasa » (APA 7 : type et établissement entre crochets).
  const typeAt = institution && !isBook ? `${type}, ${institution}` : type;

  switch (format) {
    case "apa": {
      // Auteur. (Année). Titre [Type]. Éditeur. URL
      const t = isBook ? title : `${title} [${typeAt}]`;
      return { text: `${dot(author)} (${year}). ${dot(t)} ${isBook ? publisher : PUBLISHER}. ${i.url}`, italic: title };
    }
    case "iso690": {
      // AUTEUR. Titre [en ligne]. Type. Éditeur, année. Disponible sur : URL (consulté le …).
      const parts = [
        `${dot(author.toUpperCase())} ${title} [en ligne].`,
        isBook ? "" : `${typeAt}.`,
        `${place ? `${place} : ` : ""}${isBook ? publisher : PUBLISHER}, ${year}.`,
        isbn ? `ISBN ${isbn}.` : "",
        number ? `N° ${number}.` : "",
        `Disponible sur : ${i.url} (consulté le ${frDate(accessed)}).`,
      ];
      return { text: parts.filter(Boolean).join(" "), italic: title };
    }
    case "mla": {
      // Auteur. Titre. Type, Éditeur, Année. URL. Accessed jour mois année.
      const acc = `${accessed.getDate()} ${MONTHS_EN[accessed.getMonth()]} ${accessed.getFullYear()}`;
      const host = i.url.replace(/^https?:\/\//, "");
      const mid = isBook ? `${publisher}, ${year}` : `${typeAt}, ${PUBLISHER}, ${year}`;
      return { text: `${dot(author)} ${dot(title)} ${mid}, ${host}. Accessed ${acc}.`, italic: title };
    }
    case "bibtex": {
      const entry = isBook ? "book" : i.category === "article" ? "article" : i.category === "memoire" || i.category === "tfc" ? "thesis" : "misc";
      const fields: [string, string][] = [
        ["author", author],
        ["title", title],
        ["year", year],
        [isBook ? "publisher" : entry === "article" ? "journal" : "institution", isBook ? publisher : isThesis && institution ? institution : PUBLISHER],
        ...(entry === "thesis" ? [["type", type] as [string, string]] : []),
        ...(place ? [["address", place] as [string, string]] : []),
        ...(isbn ? [["isbn", isbn] as [string, string]] : []),
        ...(number ? [["number", number] as [string, string]] : []),
        ...(catalogSubjects(cat).length ? [["keywords", catalogSubjects(cat).join(", ")] as [string, string]] : []),
        ...(cat.language ? [["langid", languageLabel(cat.language).toLowerCase()] as [string, string]] : []),
        ["url", i.url],
        // Date locale (toISOString passerait en UTC : un jour de moins juste après minuit à Kinshasa).
        ["urldate", `${accessed.getFullYear()}-${String(accessed.getMonth() + 1).padStart(2, "0")}-${String(accessed.getDate()).padStart(2, "0")}`],
      ];
      const body = fields.map(([k, v]) => `  ${k} = {${k === "url" ? v : bibEscape(v)}}`).join(",\n");
      return { text: `@${entry}{${bibKey(author, year, title)},\n${body}\n}` };
    }
    case "ris": {
      // Format RIS (Zotero, Mendeley, EndNote) : une ligne « XX  - valeur » par champ.
      const ty = isBook ? "EBOOK" : i.category === "article" ? "JOUR" : isThesis ? "THES" : "GEN";
      const lines: [string, string][] = [
        ["TY", ty],
        ["AU", author],
        ["TI", title],
        ["PY", year],
        ["PB", isThesis && institution ? institution : isBook ? publisher : PUBLISHER],
        ...(place ? [["CY", place] as [string, string]] : []),
        ...(isThesis ? [["M3", type] as [string, string]] : []),
        ...(tidy(cat.supervisor) ? [["A3", tidy(cat.supervisor)] as [string, string]] : []),
        ...(isbn ? [["SN", isbn] as [string, string]] : []),
        ...(number ? [["ID", number] as [string, string]] : []),
        ...catalogSubjects(cat).map((k) => ["KW", k] as [string, string]),
        ...(cat.language ? [["LA", languageLabel(cat.language)] as [string, string]] : []),
        ...(tidy(i.abstract) ? [["AB", tidy(i.abstract)] as [string, string]] : []),
        ["UR", i.url],
        ["DB", PUBLISHER],
        ["Y2", `${accessed.getFullYear()}/${String(accessed.getMonth() + 1).padStart(2, "0")}/${String(accessed.getDate()).padStart(2, "0")}`],
        ["ER", ""],
      ];
      return { text: lines.map(([k, v]) => `${k}  - ${v}`.trimEnd()).join("\n") };
    }
    case "dc": {
      const identifiers = [i.url, ...(number ? [number] : []), ...(isbn ? [`ISBN ${isbn}`] : [])];
      return {
        text: buildDublinCoreXml({
          title,
          creator: tidy(i.author) || null,
          contributors: tidy(cat.supervisor) ? [tidy(cat.supervisor)] : [],
          subjects: catalogSubjects(cat),
          description: tidy(i.abstract) || null,
          publisher: isThesis && institution ? institution : isBook ? publisher : PUBLISHER,
          date: Number(year) || null,
          type: dcType(i.category),
          format: "application/pdf",
          identifiers,
          language: tidy(cat.language) || "fr",
        }),
      };
    }
  }
}

/** Type Dublin Core (vocabulaire info:eu-repo, reconnu par OpenAIRE et BASE). */
export function dcType(category: string): string {
  switch (category) {
    case "livre": return "info:eu-repo/semantics/book";
    case "memoire": return "info:eu-repo/semantics/masterThesis";
    case "tfc": return "info:eu-repo/semantics/bachelorThesis";
    case "article": return "info:eu-repo/semantics/article";
    default: return "info:eu-repo/semantics/other";
  }
}

export const CITATION_FORMATS: { id: CitationFormat; label: string }[] = [
  { id: "apa", label: "APA 7" },
  { id: "iso690", label: "ISO 690" },
  { id: "mla", label: "MLA 9" },
  { id: "bibtex", label: "BibTeX" },
  { id: "ris", label: "RIS" },
  { id: "dc", label: "Dublin Core" },
];

/** Formats de notice (code), affichés en police à chasse fixe et téléchargeables. */
export const NOTICE_FILES: Partial<Record<CitationFormat, { ext: string; mime: string }>> = {
  bibtex: { ext: "bib", mime: "application/x-bibtex" },
  ris: { ext: "ris", mime: "application/x-research-info-systems" },
  dc: { ext: "xml", mime: "application/xml" },
};
