// Catalogage bibliographique : listes de référence (classification Dewey, langues) et petites
// fonctions communes au formulaire d'administration, aux fiches publiques, au référencement
// (src/seo/pageSeo.ts) et aux exports de notice (src/lib/citation.ts).
//
// Code pur (ni React, ni DOM) : utilisé aussi par les fonctions Cloudflare.

/** Divisions de la Classification décimale de Dewey (deuxième sommaire, 3 chiffres). */
export const DEWEY_DIVISIONS: { code: string; label: string }[] = [
  { code: "000", label: "Informatique, savoir et systèmes" },
  { code: "010", label: "Bibliographies" },
  { code: "020", label: "Bibliothéconomie et sciences de l'information" },
  { code: "030", label: "Encyclopédies et ouvrages de référence" },
  { code: "050", label: "Revues et publications en série" },
  { code: "060", label: "Associations, organisations et muséologie" },
  { code: "070", label: "Médias, journalisme et édition" },
  { code: "080", label: "Recueils généraux, citations" },
  { code: "090", label: "Manuscrits et livres rares" },
  { code: "100", label: "Philosophie" },
  { code: "110", label: "Métaphysique" },
  { code: "120", label: "Épistémologie" },
  { code: "130", label: "Parapsychologie et occultisme" },
  { code: "140", label: "Écoles philosophiques" },
  { code: "150", label: "Psychologie" },
  { code: "160", label: "Logique" },
  { code: "170", label: "Éthique (morale)" },
  { code: "180", label: "Philosophie ancienne, médiévale et orientale" },
  { code: "190", label: "Philosophie occidentale moderne" },
  { code: "200", label: "Religion" },
  { code: "210", label: "Philosophie et théorie de la religion" },
  { code: "220", label: "Bible" },
  { code: "230", label: "Christianisme et théologie chrétienne" },
  { code: "240", label: "Vie et pratique chrétiennes" },
  { code: "250", label: "Pastorale et ordres religieux chrétiens" },
  { code: "260", label: "Église et société, organisation ecclésiale" },
  { code: "270", label: "Histoire du christianisme" },
  { code: "280", label: "Confessions et Églises chrétiennes" },
  { code: "290", label: "Autres religions" },
  { code: "300", label: "Sciences sociales, sociologie et anthropologie" },
  { code: "310", label: "Statistiques" },
  { code: "320", label: "Science politique" },
  { code: "330", label: "Économie" },
  { code: "340", label: "Droit" },
  { code: "350", label: "Administration publique et science militaire" },
  { code: "360", label: "Problèmes et services sociaux" },
  { code: "370", label: "Éducation" },
  { code: "380", label: "Commerce, communications et transports" },
  { code: "390", label: "Coutumes, savoir-vivre et folklore" },
  { code: "400", label: "Langage" },
  { code: "410", label: "Linguistique" },
  { code: "420", label: "Anglais" },
  { code: "430", label: "Allemand et langues germaniques" },
  { code: "440", label: "Français et langues romanes" },
  { code: "450", label: "Italien, roumain et langues apparentées" },
  { code: "460", label: "Espagnol et portugais" },
  { code: "470", label: "Latin et langues italiques" },
  { code: "480", label: "Grec et langues helléniques" },
  { code: "490", label: "Autres langues (dont langues africaines)" },
  { code: "500", label: "Sciences de la nature et mathématiques" },
  { code: "510", label: "Mathématiques" },
  { code: "520", label: "Astronomie" },
  { code: "530", label: "Physique" },
  { code: "540", label: "Chimie" },
  { code: "550", label: "Sciences de la Terre" },
  { code: "560", label: "Paléontologie" },
  { code: "570", label: "Biologie, sciences de la vie" },
  { code: "580", label: "Botanique" },
  { code: "590", label: "Zoologie" },
  { code: "600", label: "Technologie (sciences appliquées)" },
  { code: "610", label: "Médecine et santé" },
  { code: "620", label: "Ingénierie" },
  { code: "630", label: "Agriculture" },
  { code: "640", label: "Vie domestique et familiale" },
  { code: "650", label: "Gestion, management et relations publiques" },
  { code: "660", label: "Génie chimique" },
  { code: "670", label: "Fabrication industrielle" },
  { code: "680", label: "Fabrication de produits spécifiques" },
  { code: "690", label: "Bâtiment et construction" },
  { code: "700", label: "Arts" },
  { code: "710", label: "Urbanisme et paysage" },
  { code: "720", label: "Architecture" },
  { code: "730", label: "Sculpture et arts plastiques" },
  { code: "740", label: "Dessin et arts décoratifs" },
  { code: "750", label: "Peinture" },
  { code: "760", label: "Arts graphiques et gravure" },
  { code: "770", label: "Photographie et arts numériques" },
  { code: "780", label: "Musique" },
  { code: "790", label: "Sports, jeux et loisirs" },
  { code: "800", label: "Littérature, rhétorique et critique" },
  { code: "810", label: "Littérature américaine" },
  { code: "820", label: "Littérature anglaise" },
  { code: "830", label: "Littératures allemande et germaniques" },
  { code: "840", label: "Littératures française et romanes" },
  { code: "850", label: "Littératures italienne et roumaine" },
  { code: "860", label: "Littératures espagnole et portugaise" },
  { code: "870", label: "Littérature latine" },
  { code: "880", label: "Littérature grecque" },
  { code: "890", label: "Autres littératures (dont africaines)" },
  { code: "900", label: "Histoire" },
  { code: "910", label: "Géographie et voyages" },
  { code: "920", label: "Biographies et généalogie" },
  { code: "930", label: "Histoire du monde ancien" },
  { code: "940", label: "Histoire de l'Europe" },
  { code: "950", label: "Histoire de l'Asie" },
  { code: "960", label: "Histoire de l'Afrique" },
  { code: "970", label: "Histoire de l'Amérique du Nord" },
  { code: "980", label: "Histoire de l'Amérique du Sud" },
  { code: "990", label: "Histoire de l'Océanie et autres régions" },
];

/** Les dix classes principales (titres de groupe dans la liste). */
export const DEWEY_CLASSES: Record<string, string> = {
  "0": "000 — Généralités, informatique",
  "1": "100 — Philosophie et psychologie",
  "2": "200 — Religion",
  "3": "300 — Sciences sociales",
  "4": "400 — Langues",
  "5": "500 — Sciences",
  "6": "600 — Techniques et sciences appliquées",
  "7": "700 — Arts et loisirs",
  "8": "800 — Littérature",
  "9": "900 — Histoire et géographie",
};

/** Langues proposées (codes ISO 639 : deux lettres, ou trois quand il n'y en a pas). */
export const CATALOG_LANGUAGES: { code: string; label: string }[] = [
  { code: "fr", label: "Français" },
  { code: "en", label: "Anglais" },
  { code: "ln", label: "Lingala" },
  { code: "sw", label: "Swahili" },
  { code: "kg", label: "Kikongo" },
  { code: "lua", label: "Tshiluba" },
  { code: "pt", label: "Portugais" },
  { code: "es", label: "Espagnol" },
  { code: "de", label: "Allemand" },
  { code: "ar", label: "Arabe" },
  { code: "la", label: "Latin" },
];

export const DEFAULT_PUBLISHER = "KMG Bibliothèque";
export const MAX_KEYWORDS = 30;

/** Champs de catalogage d'une publication (tous facultatifs). */
export interface CatalogFields {
  language?: string | null;
  keywords?: string[] | null;
  dewey_class?: string | null;
  publication_year?: number | null;
  publisher?: string | null;
  publication_place?: string | null;
  isbn?: string | null;
  institution?: string | null;
  faculty?: string | null;
  supervisor?: string | null;
}

function tidy(s: string | null | undefined): string {
  return (s ?? "").replace(/\s+/g, " ").trim();
}

export function deweyLabel(code: string | null | undefined): string | null {
  if (!code) return null;
  return DEWEY_DIVISIONS.find((d) => d.code === code)?.label ?? null;
}

/** « 370 Éducation » — forme affichée et exportée de l'indice Dewey. */
export function deweyText(code: string | null | undefined): string | null {
  const label = deweyLabel(code);
  return label ? `${code} ${label}` : null;
}

export function languageLabel(code: string | null | undefined): string {
  const c = tidy(code) || "fr";
  return CATALOG_LANGUAGES.find((l) => l.code === c)?.label ?? c;
}

/**
 * Mots-clés saisis librement (virgule, point-virgule ou retour à la ligne) → liste propre :
 * espaces resserrés, doublons retirés (sans tenir compte des majuscules), 30 au plus, 80 caractères au plus.
 */
export function parseKeywords(input: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of input.split(/[,;\n\r]+/)) {
    const k = tidy(raw).slice(0, 80);
    if (!k) continue;
    const key = k.toLocaleLowerCase("fr");
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(k);
    if (out.length >= MAX_KEYWORDS) break;
  }
  return out;
}

export function cleanKeywords(list: string[] | null | undefined): string[] {
  return parseKeywords((list ?? []).join("\n"));
}

/** Année retenue : année d'édition / de soutenance si saisie, sinon année de mise en ligne. */
export function catalogYear(p: CatalogFields & { created_at?: string | null }): number | null {
  if (p.publication_year) return p.publication_year;
  if (!p.created_at) return null;
  const d = new Date(p.created_at);
  return Number.isNaN(d.getTime()) ? null : d.getUTCFullYear();
}

export function catalogPublisher(p: CatalogFields): string {
  return tidy(p.publisher) || DEFAULT_PUBLISHER;
}

/** ISBN : champ dédié, sinon celui écrit dans la description (« ISBN : 978-… »), comme avant. */
export function catalogIsbn(p: CatalogFields & { description?: string | null }): string | null {
  const own = tidy(p.isbn);
  if (own) return own;
  return (p.description || "").match(/ISBN[:\s]*([0-9Xx-]{10,17})/)?.[1] ?? null;
}

/** ISBN-10 ou ISBN-13 valide (clé de contrôle comprise) ; tirets et espaces ignorés. */
export function isValidIsbn(value: string): boolean {
  const s = value.replace(/[\s-]/g, "").toUpperCase();
  if (/^\d{9}[\dX]$/.test(s)) {
    let sum = 0;
    for (let i = 0; i < 10; i++) sum += (s[i] === "X" ? 10 : Number(s[i])) * (10 - i);
    return sum % 11 === 0;
  }
  if (/^\d{13}$/.test(s)) {
    let sum = 0;
    for (let i = 0; i < 13; i++) sum += Number(s[i]) * (i % 2 ? 3 : 1);
    return sum % 10 === 0;
  }
  return false;
}

/** Sujets exportés (Dublin Core subject, RIS KW) : mots-clés puis indice Dewey. */
export function catalogSubjects(p: CatalogFields): string[] {
  const subjects = cleanKeywords(p.keywords);
  const dewey = deweyText(p.dewey_class);
  if (dewey) subjects.push(dewey);
  return subjects;
}

// ─── Notice Dublin Core (XML, oai_dc) ───────────────────────────────────────
export interface DublinCoreRecord {
  title: string;
  creator: string | null;
  contributors?: string[];
  subjects: string[];
  description?: string | null;
  publisher: string;
  date?: number | null;
  type: string;
  format?: string;
  identifiers: string[];
  language: string;
  rights?: string;
}

function xmlEsc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export function buildDublinCoreXml(r: DublinCoreRecord): string {
  const el = (name: string, v: string | number | null | undefined) =>
    v === null || v === undefined || String(v).trim() === "" ? "" : `  <dc:${name}>${xmlEsc(String(v).trim())}</dc:${name}>\n`;
  return (
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<oai_dc:dc xmlns:oai_dc="http://www.openarchives.org/OAI/2.0/oai_dc/" xmlns:dc="http://purl.org/dc/elements/1.1/" ` +
    `xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" ` +
    `xsi:schemaLocation="http://www.openarchives.org/OAI/2.0/oai_dc/ http://www.openarchives.org/OAI/2.0/oai_dc.xsd">\n` +
    el("title", r.title) +
    el("creator", r.creator) +
    (r.contributors ?? []).map((c) => el("contributor", c)).join("") +
    r.subjects.map((s) => el("subject", s)).join("") +
    el("description", r.description) +
    el("publisher", r.publisher) +
    el("date", r.date) +
    el("type", r.type) +
    el("format", r.format) +
    r.identifiers.map((i) => el("identifier", i)).join("") +
    el("language", r.language) +
    el("rights", r.rights) +
    `</oai_dc:dc>\n`
  );
}
