import { Capacitor } from "@capacitor/core";
import { supabase } from "@/integrations/supabase/client";
import { isSearchBot } from "@/lib/is-bot";

/**
 * Compteur des visites du site (page « Visiteurs » de l'administration, table site_visits).
 * Visiteur anonyme = identifiant tiré au hasard et gardé sur l'appareil ; aucune adresse IP n'est
 * enregistrée. Le pays vient de Cloudflare (/cdn-cgi/trace, même site), une fois par visite.
 * Si l'utilisateur est connecté, la base rattache elle-même son compte (auth.uid()).
 */
const VISITOR_KEY = "kmg-visitor-id";
const SESSION_KEY = "kmg-visit-session";
const COUNTRY_KEY = "kmg-visit-country";
const REFERRER_KEY = "kmg-visit-referrer";

function randomId(): string {
  try {
    return crypto.randomUUID().replace(/-/g, "");
  } catch {
    return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
  }
}

function stored(store: Storage | undefined, key: string, make: () => string): string {
  try {
    const v = store?.getItem(key);
    if (v) return v;
    const fresh = make();
    store?.setItem(key, fresh);
    return fresh;
  } catch {
    return make();
  }
}

/** Ces pages ne sont pas comptées : administration et pages techniques. */
export function isCountedPath(path: string): boolean {
  return !/^\/(admin|auth\/callback|reset-password|~oauth)(\/|$)/.test(path);
}

export function deviceOf(userAgent: string, width: number): "mobile" | "tablet" | "desktop" {
  if (/ipad|tablet|(android(?!.*mobile))/i.test(userAgent)) return "tablet";
  if (/mobi|iphone|ipod|android/i.test(userAgent) || width < 640) return "mobile";
  return "desktop";
}

/** Site d'où vient le visiteur (google.com, facebook.com…), sans le chemin ; vide si direct ou interne. */
export function referrerHostOf(referrer: string, ownHost: string): string | null {
  try {
    if (!referrer) return null;
    const host = new URL(referrer).hostname.replace(/^www\./, "").replace(/^m\./, "").toLowerCase();
    const own = ownHost.replace(/^www\./, "").toLowerCase();
    if (!host || host === own || host === "localhost") return null;
    if (host === "l.facebook.com" || host === "lm.facebook.com") return "facebook.com";
    if (host === "android-app" || host.startsWith("com.google.android")) return "google.com";
    return host.slice(0, 120);
  } catch {
    return null;
  }
}

let countryPromise: Promise<string | null> | null = null;
function country(): Promise<string | null> {
  if (countryPromise) return countryPromise;
  countryPromise = (async () => {
    try {
      const known = sessionStorage.getItem(COUNTRY_KEY);
      if (known !== null) return known || null;
    } catch { /* stockage bloqué */ }
    if (Capacitor.isNativePlatform() || !/kmgbibliotheque\.com$|pages\.dev$/.test(location.hostname)) return null;
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 2500);
      const text = await fetch("/cdn-cgi/trace", { signal: ctrl.signal, cache: "no-store" }).then((r) => r.text());
      clearTimeout(timer);
      const loc = /^loc=([A-Z]{2})$/m.exec(text)?.[1] ?? "";
      try { sessionStorage.setItem(COUNTRY_KEY, loc); } catch { /* sans gravité */ }
      return loc || null;
    } catch {
      return null;
    }
  })();
  return countryPromise;
}

let last = { path: "", at: 0 };

/** Compte une page vue. Ne gêne jamais la navigation : toute erreur est ignorée. */
export function recordSiteVisit(pathname: string) {
  try {
    if (import.meta.env.DEV || import.meta.env.MODE === "test") return;
    if (isSearchBot() || !isCountedPath(pathname)) return;
    const now = Date.now();
    if (last.path === pathname && now - last.at < 5000) return; // même page affichée deux fois de suite
    last = { path: pathname, at: now };

    const visitor_id = stored(globalThis.localStorage, VISITOR_KEY, randomId);
    const session_id = stored(globalThis.sessionStorage, SESSION_KEY, randomId);
    // Origine : retenue à la première page de la visite seulement.
    const referrer_host = stored(globalThis.sessionStorage, REFERRER_KEY, () => referrerHostOf(document.referrer, location.hostname) ?? "") || null;
    const p = Capacitor.getPlatform();
    const platform = p === "android" || p === "ios" ? p : "web";
    const device = deviceOf(navigator.userAgent, window.innerWidth);
    const path = pathname.slice(0, 300) || "/";

    void country().then((c) =>
      supabase.from("site_visits").insert({ visitor_id, session_id, path, referrer_host, device, platform, country: c }),
    ).then(() => undefined, () => undefined);
  } catch { /* le compteur ne gêne jamais le site */ }
}
