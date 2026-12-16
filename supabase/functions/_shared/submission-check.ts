// Robot de vérification des ouvrages soumis — logique pure, sans accès réseau.
// Utilisée par la fonction « review-submission » et testée par vitest
// (src/lib/submission-check.test.ts). Aucune API propre à Deno ici.

export type CheckLevel = "ok" | "warning" | "blocking";

export interface ReviewCheck {
  id: string;
  level: CheckLevel;
  label: string;
  detail?: string;
}

/** Seuils (modifiables ici, puis redéploiement). */
export const RULES = {
  minPages: { livre: 10, article: 4 } as Record<string, number>,
  minSummary: 300,
  minSummaryHard: 50,
  minKeywords: 3,
  minCoverWidth: 600,
  /** Caractères par page en dessous desquels le PDF est considéré comme scanné (images). */
  minCharsPerPage: 200,
  /** Part du texte retrouvée dans un autre ouvrage : avertissement, puis blocage. */
  copyWarn: 0.15,
  copyBlock: 0.5,
  shingleSize: 5,
  /** On garde 1 empreinte sur 8 (échantillonnage déterministe). */
  sampleModulo: 8,
  maxHashes: 20000,
};

/** Texte comparable : minuscules, sans accents, mots alphanumériques seulement. */
export function normalizeWords(text: string): string[] {
  return (text || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .match(/[a-z0-9]+/g) ?? [];
}

function fnv1a(str: string, seed: number): number {
  let h = seed >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/**
 * Empreintes du texte : suites de 5 mots, hachées, échantillonnées (1 sur 8).
 * Deux textes qui partagent des passages partagent des empreintes, quelle que soit la mise en page.
 * Valeurs < 2^53 (entiers JavaScript exacts, stockés en bigint).
 */
export function fingerprint(text: string): number[] {
  const words = normalizeWords(text);
  const n = RULES.shingleSize;
  const out = new Set<number>();
  for (let i = 0; i + n <= words.length; i++) {
    const sh = words.slice(i, i + n).join(" ");
    const h1 = fnv1a(sh, 0x811c9dc5);
    if (h1 % RULES.sampleModulo !== 0) continue;
    const h2 = fnv1a(sh, 0x9e3779b9) & 0x1fffff;
    out.add(h1 * 0x200000 + h2);
    if (out.size >= RULES.maxHashes) break;
  }
  return [...out].sort((a, b) => a - b);
}

/** Part des empreintes de A retrouvées dans B (0 à 1). */
export function containment(a: number[], b: number[]): number {
  if (a.length === 0) return 0;
  const set = new Set(b);
  let shared = 0;
  for (const h of a) if (set.has(h)) shared++;
  return shared / a.length;
}

const STOPWORDS: Record<string, string[]> = {
  fr: ["le", "la", "les", "des", "et", "est", "dans", "une", "que", "pour", "qui", "pas", "sur", "avec", "du", "au", "nous", "sont", "par", "cette"],
  en: ["the", "and", "of", "to", "is", "in", "that", "for", "with", "are", "this", "be", "on", "as", "by", "was", "it", "from", "have", "not"],
};

/** Langue dominante (français ou anglais) d'après les mots outils ; null si indécidable. */
export function detectLanguage(text: string): "fr" | "en" | null {
  const words = normalizeWords(text).slice(0, 20000);
  if (words.length < 50) return null;
  const counts: Record<string, number> = { fr: 0, en: 0 };
  const sets = Object.fromEntries(Object.entries(STOPWORDS).map(([k, v]) => [k, new Set(v)]));
  for (const w of words) for (const lang of ["fr", "en"]) if (sets[lang].has(w)) counts[lang]++;
  const total = counts.fr + counts.en;
  if (total < 20) return null;
  if (counts.fr / total >= 0.7) return "fr";
  if (counts.en / total >= 0.7) return "en";
  return null;
}

/** Dimensions d'une image JPEG, PNG ou WebP lues dans son en-tête ; null si format inconnu. */
export function imageSize(bytes: Uint8Array): { width: number; height: number } | null {
  const b = bytes;
  // PNG : signature puis bloc IHDR.
  if (b.length > 24 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) {
    const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
    return { width: dv.getUint32(16), height: dv.getUint32(20) };
  }
  // JPEG : on parcourt les segments jusqu'au SOF.
  if (b.length > 4 && b[0] === 0xff && b[1] === 0xd8) {
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) { i++; continue; }
      const marker = b[i + 1];
      const len = (b[i + 2] << 8) | b[i + 3];
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
        return { height: (b[i + 5] << 8) | b[i + 6], width: (b[i + 7] << 8) | b[i + 8] };
      }
      i += 2 + len;
    }
    return null;
  }
  // WebP : RIFF....WEBP puis VP8 / VP8L / VP8X.
  if (b.length > 30 && b[0] === 0x52 && b[1] === 0x49 && b[8] === 0x57 && b[9] === 0x45) {
    const chunk = String.fromCharCode(b[12], b[13], b[14], b[15]);
    if (chunk === "VP8 ") return { width: ((b[27] << 8) | b[26]) & 0x3fff, height: ((b[29] << 8) | b[28]) & 0x3fff };
    if (chunk === "VP8L") {
      const v = b[21] | (b[22] << 8) | (b[23] << 16) | (b[24] << 24);
      return { width: (v & 0x3fff) + 1, height: ((v >> 14) & 0x3fff) + 1 };
    }
    if (chunk === "VP8X") {
      return { width: 1 + (b[24] | (b[25] << 8) | (b[26] << 16)), height: 1 + (b[27] | (b[28] << 8) | (b[29] << 16)) };
    }
  }
  return null;
}

/** Titre comparable (doublons). */
export function normalizeTitle(title: string): string {
  return normalizeWords(title).join(" ");
}

export interface MetaInput {
  category: string;
  declaredPages: number | null;
  realPages: number | null;
  textChars: number;
  summary: string | null;
  keywords: string[];
  authorBio: string | null;
  declaredLanguage: string;
  detectedLanguage: "fr" | "en" | null;
  cover: { width: number; height: number } | null;
  coverPresent: boolean;
}

/** Contrôles déterministes sur le fichier et la fiche. */
export function metadataChecks(m: MetaInput): ReviewCheck[] {
  const out: ReviewCheck[] = [];
  const minPages = RULES.minPages[m.category] ?? RULES.minPages.livre;

  if (m.realPages == null) {
    out.push({ id: "pdf", level: "blocking", label: "Le PDF ne peut pas être ouvert", detail: "Fichier endommagé ou protégé par un mot de passe : envoyez un PDF ordinaire." });
  } else {
    out.push({ id: "pdf", level: "ok", label: `PDF lisible (${m.realPages} pages)` });
    out.push(m.realPages >= minPages
      ? { id: "pages_min", level: "ok", label: `Nombre de pages suffisant (minimum ${minPages})` }
      : { id: "pages_min", level: "blocking", label: `Ouvrage trop court : ${m.realPages} pages pour ${minPages} au minimum` });
    if (m.declaredPages && Math.abs(m.declaredPages - m.realPages) > Math.max(2, Math.round(m.realPages * 0.1))) {
      out.push({ id: "pages_declared", level: "warning", label: "Nombre de pages déclaré différent du fichier", detail: `Déclaré : ${m.declaredPages} · dans le PDF : ${m.realPages}. Corrigez le nombre de pages.` });
    }
    const perPage = m.textChars / Math.max(m.realPages, 1);
    out.push(perPage >= RULES.minCharsPerPage
      ? { id: "text_layer", level: "ok", label: "Texte sélectionnable (PDF issu d'un traitement de texte)" }
      : { id: "text_layer", level: "warning", label: "PDF scanné (pages en images)", detail: "Le texte n'est pas sélectionnable : la recherche dans le texte et la vérification des copies sont limitées. Envoyez si possible le PDF exporté depuis Word." });
  }

  if (!m.coverPresent) {
    out.push({ id: "cover", level: "blocking", label: "Couverture absente" });
  } else if (!m.cover) {
    out.push({ id: "cover", level: "warning", label: "Couverture illisible", detail: "Format d'image non reconnu : envoyez un JPG, PNG ou WebP." });
  } else if (m.cover.width < RULES.minCoverWidth) {
    out.push({ id: "cover", level: "warning", label: "Couverture de petite taille", detail: `${m.cover.width} × ${m.cover.height} pixels : ${RULES.minCoverWidth} pixels de large au minimum pour un affichage net.` });
  } else if (m.cover.width >= m.cover.height) {
    out.push({ id: "cover", level: "warning", label: "Couverture à l'horizontale", detail: "Une couverture de livre est verticale (plus haute que large)." });
  } else {
    out.push({ id: "cover", level: "ok", label: `Couverture correcte (${m.cover.width} × ${m.cover.height})` });
  }

  const summaryLen = (m.summary ?? "").trim().length;
  out.push(summaryLen >= RULES.minSummary
    ? { id: "summary", level: "ok", label: "Résumé suffisant" }
    : summaryLen >= RULES.minSummaryHard
      ? { id: "summary", level: "warning", label: "Résumé court", detail: `${summaryLen} caractères : ${RULES.minSummary} au moins sont conseillés (objet, contenu, public visé).` }
      : { id: "summary", level: "blocking", label: "Résumé absent ou trop court" });

  out.push(m.keywords.length >= RULES.minKeywords
    ? { id: "keywords", level: "ok", label: "Mots-clés renseignés" }
    : { id: "keywords", level: "warning", label: "Peu de mots-clés", detail: `Indiquez au moins ${RULES.minKeywords} mots-clés : ils aident les lecteurs à trouver l'ouvrage.` });

  if (!(m.authorBio ?? "").trim()) {
    out.push({ id: "bio", level: "warning", label: "Biographie de l'auteur absente" });
  }

  if (m.detectedLanguage && ["fr", "en"].includes(m.declaredLanguage) && m.detectedLanguage !== m.declaredLanguage) {
    out.push({ id: "language", level: "warning", label: "Langue déclarée différente du texte", detail: `Le texte semble écrit en ${m.detectedLanguage === "fr" ? "français" : "anglais"}.` });
  }
  return out;
}

/** Note de 0 à 100 et verdict global. */
export function verdictOf(checks: ReviewCheck[]): { verdict: CheckLevel; score: number } {
  const blocking = checks.filter((c) => c.level === "blocking").length;
  const warnings = checks.filter((c) => c.level === "warning").length;
  return {
    verdict: blocking ? "blocking" : warnings ? "warning" : "ok",
    score: Math.max(0, 100 - blocking * 30 - warnings * 8),
  };
}
