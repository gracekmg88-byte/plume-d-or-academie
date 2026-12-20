import { Capacitor } from "@capacitor/core";
import { supabase } from "@/integrations/supabase/client";
import { historyIndex } from "@/lib/nav-history";

/**
 * Invitation à créer un compte (lecture, favoris, notes).
 * Le compteur n'enregistre aucune donnée personnelle (table signup_invite_events).
 */
export type InviteSource = "reading" | "favorite" | "note";
export type InviteEvent = "shown" | "google" | "email" | "later" | "created" | "login";

const RETURN_KEY = "kmg-auth-return";
const OPEN_READER_KEY = "kmg-open-reader";
const SOURCE_KEY = "kmg-signup-invite-source";
const FRESH_MS = 30 * 60 * 1000; // au-delà, la connexion n'a plus de lien avec l'invitation
export const OPEN_INVITE_EVENT = "kmg:signup-invite";

const session = () => sessionStorage;
function read(store: () => Storage, key: string): string | null {
  try { return store().getItem(key); } catch { return null; }
}
function write(store: () => Storage, key: string, value: string | null) {
  try {
    if (value === null) store().removeItem(key);
    else store().setItem(key, value);
  } catch { /* stockage bloqué : sans gravité */ }
}

export function logInvite(source: InviteSource, event: InviteEvent) {
  try {
    const p = Capacitor.getPlatform();
    const platform = p === "android" || p === "ios" ? p : "web";
    void supabase.from("signup_invite_events").insert({ source, event, platform }).then(() => undefined, () => undefined);
  } catch { /* le compteur ne gêne jamais la lecture */ }
}

/** Adresse interne seulement : jamais un autre site, jamais la page de connexion elle-même. */
export function isSafeReturnPath(path: unknown): path is string {
  return typeof path === "string" && /^\/(?![/\\])/.test(path) && !/^\/(auth|admin|reset-password)(\/|\?|#|$)/.test(path);
}

function readFresh<T extends { t: number }>(key: string): T | null {
  try {
    const v = JSON.parse(read(session, key) || "null") as T | null;
    return v && Date.now() - v.t < FRESH_MS ? v : null;
  } catch { return null; }
}

/**
 * Page à retrouver après la connexion. Appelée à chaque changement de page (AuthReturnTracker) et,
 * avec le numéro de page du livre, depuis le lecteur. Les pages de connexion sont ignorées.
 */
export function rememberReturn(page?: number) {
  const params = new URLSearchParams(window.location.search);
  if (page && page > 0) params.set("page", String(page));
  const qs = params.toString();
  const path = window.location.pathname + (qs ? `?${qs}` : "");
  if (isSafeReturnPath(path)) write(session, RETURN_KEY, JSON.stringify({ path, idx: page ? null : historyIndex() }));
}
/** Lue une seule fois. */
export function takeReturn(): { path: string; back: boolean } | null {
  let v: { path?: unknown; idx?: number | null } | null = null;
  try { v = JSON.parse(read(session, RETURN_KEY) || "null"); } catch { /* illisible */ }
  write(session, RETURN_KEY, null);
  if (!v || !isSafeReturnPath(v.path)) return null;
  // La page quittée est juste derrière dans l'historique : un vrai retour garde aussi la position.
  return { path: v.path, back: typeof v.idx === "number" && historyIndex() === v.idx + 1 };
}

/** La personne a choisi de s'inscrire depuis l'invitation : le résultat sera compté à la connexion. */
export function startSignup(source: InviteSource, how: "google" | "email", page?: number) {
  logInvite(source, how);
  write(session, SOURCE_KEY, JSON.stringify({ source, t: Date.now() }));
  rememberReturn(page);
  if (source === "reading") write(session, OPEN_READER_KEY, window.location.pathname);
}

/** Connexion demandée pour lire ce document : la page doit s'ouvrir directement sur le lecteur (une fois). */
export function takeOpenReader(): boolean {
  if (read(session, OPEN_READER_KEY) !== window.location.pathname) return false;
  write(session, OPEN_READER_KEY, null);
  return true;
}

/** Après la connexion : nouveau compte ou compte existant ? null si l'invitation n'y est pour rien. */
export function finishSignup(user: { created_at?: string }): "created" | "login" | null {
  const v = readFresh<{ source: InviteSource; t: number }>(SOURCE_KEY);
  write(session, SOURCE_KEY, null);
  if (!v) return null;
  // 5 min de marge : l'horloge du téléphone peut être décalée.
  const created = !!user.created_at && Date.parse(user.created_at) >= v.t - 5 * 60 * 1000;
  const outcome = created ? "created" : "login";
  logInvite(v.source, outcome);
  return outcome;
}

/** Ouvre la fenêtre d'inscription (SignupInviteHost), par exemple depuis « Favori » ou « Notes ». */
export function openSignupInvite(detail: { source: "favorite" | "note"; publicationId?: string; page?: number }) {
  window.dispatchEvent(new CustomEvent(OPEN_INVITE_EVENT, { detail }));
}
