import { supabase } from "@/integrations/supabase/client";

/** Prévient Google que le plan du site a changé. N'attend pas et ne bloque jamais l'action en cours. */
export function notifyGoogle() {
  void supabase.functions.invoke("gsc-admin", { body: { action: "submit" } }).catch(() => {});
}

export type IndexState = "indexed" | "waiting" | "unknown" | "excluded" | "error";
export interface InspectedUrl { url: string; state: IndexState; label: string }
export interface IndexReport { at: string; results: InspectedUrl[] }

export const INSPECT_BATCH = 10;
const CACHE_KEY = "kmg-gsc-index-report";
const CACHE_MS = 24 * 60 * 60 * 1000;

export function sitemapUrls(xml: string): string[] {
  return [...new Set([...xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map((m) => m[1].replace(/&amp;/g, "&")))];
}

export function countStates(results: InspectedUrl[]): Record<IndexState, number> {
  const n: Record<IndexState, number> = { indexed: 0, waiting: 0, unknown: 0, excluded: 0, error: 0 };
  for (const r of results) n[r.state] += 1;
  return n;
}

export function readIndexReport(): IndexReport | null {
  try {
    const r = JSON.parse(localStorage.getItem(CACHE_KEY) ?? "null");
    return r && Array.isArray(r.results) && typeof r.at === "string" ? r : null;
  } catch { return null; }
}

export const isFresh = (r: IndexReport | null) => !!r && Date.now() - new Date(r.at).getTime() < CACHE_MS;

/** Demande à Google l'état réel de chaque page du plan du site, par petits groupes. */
export async function runIndexReport(onProgress: (done: number, total: number) => void): Promise<IndexReport> {
  const res = await fetch("/sitemap.xml");
  const urls = res.ok ? sitemapUrls(await res.text()) : [];
  if (urls.length === 0) throw new Error("Le plan du site n'a pas pu être lu.");
  const results: InspectedUrl[] = [];
  onProgress(0, urls.length);
  for (let i = 0; i < urls.length; i += INSPECT_BATCH) {
    const group = urls.slice(i, i + INSPECT_BATCH);
    const { data, error } = await supabase.functions.invoke("gsc-admin", { body: { action: "inspect", urls: group } });
    if (error || !Array.isArray(data?.results)) throw new Error("Google n'a pas répondu. Réessayez dans quelques minutes.");
    results.push(...data.results);
    onProgress(results.length, urls.length);
  }
  if (results.every((r) => r.state === "error")) throw new Error("Google n'a pas répondu. Réessayez dans quelques minutes.");
  const report = { at: new Date().toISOString(), results };
  try { localStorage.setItem(CACHE_KEY, JSON.stringify(report)); } catch { /* stockage indisponible */ }
  return report;
}
