// Suivi des pages réellement lues (programme auteurs).
//
// Le navigateur ne fait que MESURER et SIGNALER : « la page N est restée affichée X ms pendant
// une lecture active ». C'est la base (reading_record_page) qui décide si la page compte, avec
// ses propres contrôles (horloge du serveur, abonnement, unicité, rythme, lectures simultanées…).
//
// Une page accumule du temps seulement si, à chaque seconde :
//   • l'onglet / l'application est au premier plan ;
//   • le lecteur PDF est visible à l'écran (au moins 30 % de sa surface) ;
//   • le lecteur a montré une activité (toucher, défilement, souris, clavier) dans les
//     N dernières secondes (réglage reading_activity_window_seconds).
// Dès que le temps d'une page atteint le seuil (reading_min_visible_seconds), un signal unique
// est envoyé pour cette page. Une simple ouverture du PDF n'envoie donc rien.
//
// Rien n'est suivi pour un visiteur non connecté, un ouvrage hors programme, l'auteur lui-même,
// un administrateur ou (selon le réglage) un lecteur non abonné : la base répond « tracked: false ».
// Toute erreur est silencieuse : le suivi ne gêne jamais la lecture.
import { useEffect, useRef } from "react";
import { Capacitor } from "@capacitor/core";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";

const TICK_MS = 1000;
const MAX_TICK_CREDIT_MS = 2000; // après une mise en veille, on ne crédite pas le temps écoulé
const VIEWER_VISIBLE_RATIO = 0.3;
const START_RETRY_MS = 30_000;

type StartResult = { tracked: boolean; session_id?: string; min_seconds?: number; activity_seconds?: number; reason?: string };
type Pending = { seq: number; page: number; visible_ms: number; tries: number };

function newSessionKey() {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

function platform(): "web" | "android" | "ios" {
  const p = Capacitor.getPlatform();
  return p === "android" || p === "ios" ? p : "web";
}

/**
 * @param publicationId ouvrage lu
 * @param page page actuellement affichée dans le lecteur (0 = aucune)
 * @param viewerElementId id de l'élément qui contient le lecteur (pour savoir s'il est à l'écran)
 * @param enabled vrai quand le PDF est effectivement chargé et affiché
 */
export function useReadingTracker(publicationId: string | undefined, page: number, viewerElementId: string, enabled: boolean) {
  const { user } = useAuth();
  const userId = user?.id;
  const pageRef = useRef(page);
  pageRef.current = page;

  useEffect(() => {
    if (!publicationId || !userId || !enabled) return;

    let disposed = false;
    let sessionId: string | null = null;
    let tracked = true;
    let minMs = 20_000;
    let activityMs = 90_000;
    let seq = 0;
    let lastStartTry = 0;
    let starting = false;
    let sending = false;
    const sessionKey = newSessionKey();
    const accumulated = new Map<number, number>();
    const signalled = new Set<number>();
    const queue: Pending[] = [];

    let lastActivity = Date.now();
    let viewerVisible = false;
    let lastTick = Date.now();

    const markActive = () => { lastActivity = Date.now(); };
    const activityEvents: (keyof WindowEventMap)[] = ["pointerdown", "pointermove", "wheel", "keydown", "touchstart", "touchmove"];
    activityEvents.forEach((ev) => window.addEventListener(ev, markActive, { passive: true, capture: true }));
    window.addEventListener("scroll", markActive, { passive: true, capture: true });

    let observer: IntersectionObserver | null = null;
    const attachObserver = () => {
      const el = document.getElementById(viewerElementId);
      if (!el || observer) return;
      observer = new IntersectionObserver(
        (entries) => { viewerVisible = entries.some((e) => e.isIntersecting && e.intersectionRatio >= VIEWER_VISIBLE_RATIO); },
        { threshold: [0, VIEWER_VISIBLE_RATIO, 0.6, 1] },
      );
      observer.observe(el);
    };
    attachObserver();

    const start = async () => {
      if (starting || sessionId || !tracked) return;
      starting = true;
      lastStartTry = Date.now();
      try {
        const { data, error } = await supabase.rpc("reading_session_start", {
          _publication_id: publicationId, _client_key: sessionKey, _platform: platform(), _app_version: null,
        });
        if (error) throw error;
        const r = (data ?? {}) as StartResult;
        if (disposed) return;
        if (!r.tracked || !r.session_id) { tracked = false; return; }
        sessionId = r.session_id;
        if (r.min_seconds) minMs = r.min_seconds * 1000;
        if (r.activity_seconds) activityMs = r.activity_seconds * 1000;
      } catch {
        // Hors ligne ou erreur réseau : nouvel essai plus tard.
      } finally {
        starting = false;
      }
    };

    const flush = async () => {
      if (sending || !sessionId || queue.length === 0) return;
      sending = true;
      try {
        while (queue.length && !disposed) {
          const item = queue[0];
          const { error } = await supabase.rpc("reading_record_page", {
            _session_id: sessionId, _seq: item.seq, _page: item.page, _visible_ms: item.visible_ms, _active: true,
          });
          if (error) {
            // Erreur réseau : on réessaiera (le serveur ignore un signal reçu deux fois).
            item.tries += 1;
            if (item.tries >= 5 || /Session de lecture inconnue|invalide|Non connecté/.test(error.message)) queue.shift();
            break;
          }
          queue.shift();
        }
      } finally {
        sending = false;
      }
    };

    const tick = () => {
      const now = Date.now();
      const delta = Math.min(now - lastTick, MAX_TICK_CREDIT_MS);
      lastTick = now;
      if (!tracked) return;
      if (!sessionId && now - lastStartTry > START_RETRY_MS) void start();
      attachObserver();

      const p = pageRef.current;
      const reading =
        p > 0 &&
        document.visibilityState === "visible" &&
        viewerVisible &&
        now - lastActivity <= activityMs;
      if (reading) {
        const total = (accumulated.get(p) ?? 0) + delta;
        accumulated.set(p, total);
        if (total >= minMs && !signalled.has(p)) {
          signalled.add(p);
          queue.push({ seq: seq++, page: p, visible_ms: Math.round(total), tries: 0 });
        }
      }
      void flush();
    };

    void start();
    const timer = window.setInterval(tick, TICK_MS);

    return () => {
      disposed = true;
      window.clearInterval(timer);
      activityEvents.forEach((ev) => window.removeEventListener(ev, markActive, { capture: true }));
      window.removeEventListener("scroll", markActive, { capture: true });
      observer?.disconnect();
      if (sessionId) void supabase.rpc("reading_session_end", { _session_id: sessionId });
    };
  }, [publicationId, userId, enabled, viewerElementId]);
}
