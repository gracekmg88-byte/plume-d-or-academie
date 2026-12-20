/**
 * Petite mémoire des pages visitées (position dans l'historique → adresse), pour que « Retour » et
 * le retour après la connexion reviennent vraiment en arrière au lieu d'empiler une page de plus.
 */
const visited = new Map<number, string>();

/** Position de la page actuelle dans l'historique (écrite par React Router). */
export function historyIndex(): number | null {
  const idx = (window.history.state as { idx?: unknown } | null)?.idx;
  return typeof idx === "number" ? idx : null;
}

export function recordVisit(path: string) {
  const idx = historyIndex();
  if (idx !== null) visited.set(idx, path);
}

/** Page du site ouverte juste avant celle-ci (null si on arrive d'ailleurs). */
export function previousPath(): string | null {
  const idx = historyIndex();
  return idx ? visited.get(idx - 1) ?? null : null;
}
