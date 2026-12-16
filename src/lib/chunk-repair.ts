// Réparation des morceaux de l'application (fichiers /assets/*.js) mal mémorisés par le navigateur.
//
// Pendant les quelques secondes où une nouvelle version se propage chez Cloudflare, un fichier
// /assets/… peut être demandé avant d'exister : Cloudflare répond alors par la page d'accueil (HTML),
// que le navigateur garde UN AN (cache « immutable » des fichiers /assets/). La page concernée
// restait cassée (« Failed to fetch dynamically imported module ») jusqu'à la version suivante.
// Ici : on retélécharge ce fichier et ceux qu'il importe en forçant le serveur (cache: "reload"),
// ce qui remplace la copie fautive, puis on recharge la page une seule fois.

const CHUNK_ERROR = /dynamically imported module|Importing a module script failed|error loading dynamically imported module/i;
const GUARD_KEY = "kmg-chunk-repair";

export function isChunkLoadError(error: unknown): boolean {
  return error instanceof Error && CHUNK_ERROR.test(error.message);
}

/** Fichiers /assets/ importés par un module (imports statiques et dynamiques relatifs). */
export function importedAssets(code: string, baseUrl: string): string[] {
  const out = new Set<string>();
  for (const m of code.matchAll(/(?:from\s*|import\s*\(\s*)["'](\.\.?\/[^"']+\.js)["']/g)) {
    try { out.add(new URL(m[1], baseUrl).href); } catch { /* adresse invalide ignorée */ }
  }
  return [...out];
}

/** Retélécharge le module fautif et ses dépendances ; true si une copie fautive a été remplacée. */
export async function refreshChunks(startUrl: string, maxFiles = 150): Promise<boolean> {
  const seen = new Set<string>();
  const queue = [startUrl];
  let repaired = false;
  while (queue.length && seen.size < maxFiles) {
    const url = queue.shift()!;
    if (seen.has(url)) continue;
    seen.add(url);
    let res: Response;
    try {
      // Copie actuelle du navigateur : est-ce du HTML à la place du JavaScript ?
      const cached = await fetch(url, { cache: "force-cache" });
      const text = await cached.text();
      const broken = !cached.ok || text.trimStart().startsWith("<");
      if (broken) {
        res = await fetch(url, { cache: "reload" });
        repaired = repaired || res.ok;
        if (!res.ok) continue;
        queue.push(...importedAssets(await res.text(), url));
      } else {
        queue.push(...importedAssets(text, url));
      }
    } catch {
      /* hors ligne : rien à faire */
    }
  }
  return repaired;
}

/** À appeler quand un module ne se charge pas : répare puis recharge la page (une fois par minute au plus). */
export async function repairAndReload(error: unknown): Promise<void> {
  if (!isChunkLoadError(error) || typeof window === "undefined") return;
  const match = (error as Error).message.match(/https?:\/\/[^\s'"]+\.js/);
  if (!match) return;
  const url = match[0].replace(/\?.*$/, "");
  if (new URL(url).origin !== window.location.origin) return;
  try {
    const last = Number(sessionStorage.getItem(GUARD_KEY) || 0);
    if (Date.now() - last < 60_000) return;
    sessionStorage.setItem(GUARD_KEY, String(Date.now()));
  } catch { /* stockage indisponible : on tente quand même une fois */ }
  const repaired = await refreshChunks(url);
  if (repaired) window.location.reload();
}
