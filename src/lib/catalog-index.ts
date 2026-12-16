// Index du catalogue : regroupe les publications par discipline (Dewey), année, langue,
// établissement, mots-clés et auteur, avec le nombre d'ouvrages de chaque entrée.
// Utilisé par la page /catalogue (React) et par sa version servie aux moteurs (src/seo/staticPages.ts),
// et par les filtres de la bibliothèque. Code pur.
import { catalogYear, cleanKeywords, DEWEY_CLASSES, deweyLabel, languageLabel, type CatalogFields } from "./catalog";

export interface IndexablePublication extends CatalogFields {
  id: string;
  title: string;
  author: string | null;
  category: string;
  created_at?: string | null;
}

export interface IndexEntry {
  key: string;
  label: string;
  count: number;
}

export interface DisciplineGroup extends IndexEntry {
  divisions: IndexEntry[];
}

export interface CatalogIndex {
  total: number;
  disciplines: DisciplineGroup[];
  unclassified: number;
  years: IndexEntry[];
  languages: IndexEntry[];
  institutions: IndexEntry[];
  keywords: IndexEntry[];
  authors: IndexEntry[];
}

function tidy(s: string | null | undefined): string {
  return (s ?? "").replace(/\s+/g, " ").trim();
}

function fold(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

/** Compte les valeurs (clé insensible aux accents et majuscules ; libellé = première forme vue). */
function tally(values: string[]): IndexEntry[] {
  const map = new Map<string, IndexEntry>();
  for (const v of values) {
    const label = tidy(v);
    if (!label) continue;
    const key = fold(label);
    const e = map.get(key);
    if (e) e.count++;
    else map.set(key, { key, label, count: 1 });
  }
  return [...map.values()];
}

const byCountThenLabel = (a: IndexEntry, b: IndexEntry) => b.count - a.count || a.label.localeCompare(b.label, "fr");

export function buildCatalogIndex(pubs: IndexablePublication[], maxKeywords = 80): CatalogIndex {
  const disciplines: DisciplineGroup[] = [];
  for (const [digit, label] of Object.entries(DEWEY_CLASSES)) {
    const inClass = pubs.filter((p) => p.dewey_class?.startsWith(digit) && deweyLabel(p.dewey_class));
    if (!inClass.length) continue;
    const divisions = tally(inClass.map((p) => p.dewey_class!))
      .map((d) => ({ key: d.label, label: `${d.label} ${deweyLabel(d.label)}`, count: d.count }))
      .sort((a, b) => a.key.localeCompare(b.key));
    disciplines.push({ key: digit, label, count: inClass.length, divisions });
  }

  const years = tally(pubs.map((p) => String(catalogYear(p) ?? ""))).sort((a, b) => b.label.localeCompare(a.label));
  const languages = tally(pubs.map((p) => p.language || "fr"))
    .map((l) => ({ ...l, key: l.label, label: languageLabel(l.label) }))
    .sort(byCountThenLabel);
  const institutions = tally(pubs.map((p) => p.institution || "")).sort(byCountThenLabel);
  const keywords = tally(pubs.flatMap((p) => cleanKeywords(p.keywords))).sort(byCountThenLabel).slice(0, maxKeywords);
  const authors = tally(pubs.map((p) => p.author || "")).sort((a, b) => a.label.localeCompare(b.label, "fr"));

  return {
    total: pubs.length,
    disciplines,
    unclassified: pubs.filter((p) => !deweyLabel(p.dewey_class)).length,
    years,
    languages,
    institutions,
    keywords,
    authors,
  };
}

/** Filtres de navigation de la bibliothèque (paramètres d'adresse). */
export interface CatalogFilters {
  /** Classe (« 3 ») ou division Dewey (« 370 »). */
  discipline?: string;
  year?: string;
  language?: string;
  institution?: string;
}

export function matchesCatalogFilters(p: IndexablePublication, f: CatalogFilters): boolean {
  if (f.discipline && !(p.dewey_class && deweyLabel(p.dewey_class) && p.dewey_class.startsWith(f.discipline))) return false;
  if (f.year && String(catalogYear(p) ?? "") !== f.year) return false;
  if (f.language && (p.language || "fr") !== f.language) return false;
  if (f.institution && fold(tidy(p.institution)) !== fold(tidy(f.institution))) return false;
  return true;
}

/** Adresse de la bibliothèque filtrée. */
export function libraryUrl(params: Record<string, string>): string {
  const q = new URLSearchParams(params).toString();
  return q ? `/bibliotheque?${q}` : "/bibliotheque";
}
