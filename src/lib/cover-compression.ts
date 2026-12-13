/** Règles de « Compresser les couvertures » (Admin › Réglages). */

export interface CoverEntry {
  id: string;
  title?: string;
  url: string;
  path?: string | null;
  size?: number | null;
  already_compressed?: boolean;
}

/** En dessous de cette taille, une couverture est déjà assez légère. */
export const SMALL_COVER_BYTES = 150 * 1024;
/** Une couverture déjà compressée par l'outil n'est reprise que si elle reste plus lourde que ceci. */
export const RECOMPRESS_ABOVE_BYTES = 400 * 1024;
/** Gain minimal pour remplacer une image (sinon on garde l'actuelle, sans perte de qualité). */
export const MIN_GAIN_RATIO = 0.15;

export type CoverDecision = "skip-small" | "skip-already" | "process";

/** Faut-il télécharger cette couverture pour la compresser ? (décidé sans la télécharger quand sa taille est connue) */
export function coverDecision(c: CoverEntry): CoverDecision {
  const size = typeof c.size === "number" ? c.size : null;
  if (c.already_compressed && (size === null || size < RECOMPRESS_ABOVE_BYTES)) return "skip-already";
  if (size !== null && size < SMALL_COVER_BYTES) return "skip-small";
  return "process";
}

/** Le résultat vaut-il la peine de remplacer l'image d'origine ? */
export function worthReplacing(oldSize: number, newSize: number): boolean {
  if (oldSize < SMALL_COVER_BYTES) return false;
  return newSize <= oldSize * (1 - MIN_GAIN_RATIO);
}

/** Nom unique : une nouvelle adresse à chaque compression (pas d'ancienne image gardée en cache). */
export function compressedCoverPath(id: string, ext: string, now = Date.now()): string {
  return `covers/compressed_${id}_${now}.${ext.replace(/[^a-z0-9]/gi, "") || "webp"}`;
}
