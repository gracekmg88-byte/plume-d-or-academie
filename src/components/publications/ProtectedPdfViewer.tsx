import { useState, useCallback, useEffect, useLayoutEffect, useMemo, useRef, type ReactNode } from "react";
import { Document, Page } from "react-pdf";
import "react-pdf/dist/esm/Page/AnnotationLayer.css";
import "react-pdf/dist/esm/Page/TextLayer.css";
import { Lock, ZoomIn, ZoomOut, ChevronLeft, ChevronRight, AlertCircle, RefreshCw, Maximize2, Minimize2, StickyNote, Bookmark } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { readCachedPdf, storePdfInCache, stablePdfKey } from "@/lib/pdf-cache";
// Moteur PDF servi par le site (et non plus par unpkg.com) : voir src/lib/pdf-engine.ts.
import { PDF_CMAP_URL, PDF_STANDARD_FONTS_URL } from "@/lib/pdf-engine";
import { useBlockScreenCapture } from "@/lib/screen-protection";
import { openPdfRangeSource, type PdfRangeSource } from "@/lib/pdf-range";

interface ProtectedPdfViewerProps {
  fileUrl: string;
  title: string;
  initialPage?: number;
  onPageChange?: (page: number) => void;
  /** Le document n'a pas pu être lu (réseau, lien expiré…) : la page peut fournir un nouveau lien. */
  onSourceError?: () => void;
  /** Page réellement affichée (0 tant que le document n'est pas chargé ou en cas d'erreur) :
   *  sert au suivi des pages lues du programme auteurs. N'influence pas l'affichage. */
  onDisplayedPage?: (page: number) => void;
  /** Aperçu : panneau affiché quand on avance après la dernière page (ex. « S'abonner pour continuer »). */
  endPanel?: ReactNode;
  /** Aperçu : nombre total de pages de l'ouvrage complet, affiché dans le compteur. */
  fullPageCount?: number | null;
  /** Panneau « Notes » : ouvert par-dessus la page, à l'intérieur du lecteur (donc visible en plein écran). */
  renderNotes?: (ctx: { page: number; close: () => void }) => ReactNode;
  /** Nombre de notes de l'ouvrage, affiché sur le bouton « Notes ». */
  notesCount?: number;
  /** Grand écran hors plein écran : le panneau est déjà affiché à côté du lecteur, le bouton est inutile. */
  hideNotesButtonOnWide?: boolean;
  /** Pages marquées d'un signet ; le bouton signet de la barre marque / démarque la page affichée. */
  bookmarkedPages?: number[];
  onToggleBookmark?: (page: number) => void;
  /** Demande extérieure d'aller à une page (clic sur une note, un signet) ; seq change à chaque demande. */
  jumpRequest?: { page: number; seq: number } | null;
}

const FULLSCREEN_PREF_PREFIX = "pdfViewer:fullscreen:";
const FULLSCREEN_AUTO_DISABLED_PREFIX = "pdfViewer:fullscreenAutoDisabled:";
const PAGE_PREF_PREFIX = "pdfViewer:page:";
const ZOOM_PREF_PREFIX = "pdfViewer:zoom:";
const SCROLL_PREF_PREFIX = "pdfViewer:scroll:";

// Zoom : 100 % = page ajustée à la largeur ; on peut agrandir jusqu'à 400 %.
const MAX_ZOOM = 4;
// Pendant le pincement, on tolère une légère réduction sous 100 % (effet élastique), corrigée au relâchement.
const PINCH_UNDERSHOOT = 0.85;
// Taille maximale d'un canvas : au-delà, certains téléphones Android affichent une page blanche.
const MAX_CANVAS_PIXELS = 12_000_000;
const DOUBLE_TAP_MS = 320;
// Glissement horizontal pour tourner les pages.
const SWIPE_MIN_PX = 60;
// Au-delà, pas de copie complète du PDF sur l'appareil (données mobiles).
const MAX_OFFLINE_COPY_BYTES = 25 * 1024 * 1024;
const SWIPE_OUT_MS = 180;
const SWIPE_IN_MS = 240;
const SWIPE_BACK_MS = 200;

type Layer = { id: number; scale: number };
type View = { dx: number; dy: number; r: number };
type Gesture = { d0: number; m0: { x: number; y: number }; base: View; L: number; T: number };
const IDENTITY: View = { dx: 0, dy: 0, r: 1 };

export function ProtectedPdfViewer({
  fileUrl, title, initialPage, onPageChange, onSourceError, onDisplayedPage, endPanel, fullPageCount,
  renderNotes, notesCount, hideNotesButtonOnWide, bookmarkedPages, onToggleBookmark, jumpRequest,
}: ProtectedPdfViewerProps) {
  // Appli Android : captures d'écran bloquées tant que le lecteur est affiché.
  useBlockScreenCapture();
  const prefKey = useMemo(() => `${FULLSCREEN_PREF_PREFIX}${stablePdfKey(fileUrl)}`, [fileUrl]);
  const autoDisabledKey = useMemo(() => `${FULLSCREEN_AUTO_DISABLED_PREFIX}${stablePdfKey(fileUrl)}`, [fileUrl]);
  const pageKey = useMemo(() => `${PAGE_PREF_PREFIX}${stablePdfKey(fileUrl)}`, [fileUrl]);
  const zoomKey = useMemo(() => `${ZOOM_PREF_PREFIX}${stablePdfKey(fileUrl)}`, [fileUrl]);
  const scrollKey = useMemo(() => `${SCROLL_PREF_PREFIX}${stablePdfKey(fileUrl)}`, [fileUrl]);

  // Read locally-saved zoom (per document)
  const initialStoredZoom = useMemo(() => {
    try {
      const raw = localStorage.getItem(zoomKey);
      const n = raw ? parseFloat(raw) : NaN;
      if (!Number.isNaN(n) && n >= 0.3 && n <= 10) return n;
    } catch { /* ignore */ }
    return null;
  }, [zoomKey]);

  // Read locally-saved page as a fallback (works offline / unlogged / reload)
  const initialResolvedPage = useMemo(() => {
    if (initialPage && initialPage > 1) return initialPage;
    try {
      const stored = localStorage.getItem(pageKey);
      const n = stored ? parseInt(stored, 10) : NaN;
      if (!Number.isNaN(n) && n > 1) return n;
    } catch { /* ignore */ }
    return 1;
  }, [initialPage, pageKey]);

  const [numPages, setNumPages] = useState<number>(0);
  // Aperçu : panneau de fin affiché après la dernière page disponible.
  const [showEnd, setShowEnd] = useState(false);
  const endPanelRef = useRef<ReactNode>(endPanel);
  endPanelRef.current = endPanel;
  const [currentPage, setCurrentPage] = useState(initialResolvedPage);
  // Rendu « double tampon » : la page affichée (front) reste visible pendant que la même page est
  // redessinée nette à la nouvelle échelle dans un calque caché ; on bascule quand il est prêt.
  const [layers, setLayers] = useState<Layer[]>(() => [{ id: 0, scale: initialStoredZoom ?? 1 }]);
  const [frontId, setFrontId] = useState(0);
  const front = layers.find((l) => l.id === frontId) ?? layers[0];
  const scale = front.scale;
  const [userZoomed, setUserZoomed] = useState(initialStoredZoom !== null);
  const [fitScale, setFitScale] = useState<number | null>(null);
  const [nativeSize, setNativeSize] = useState<{ w: number; h: number } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [needsFullscreenGesture, setNeedsFullscreenGesture] = useState(false);
  const [autoFullscreenDisabled, setAutoFullscreenDisabled] = useState<boolean>(() => {
    try { return localStorage.getItem(`${FULLSCREEN_AUTO_DISABLED_PREFIX}${stablePdfKey(fileUrl)}`) === "1"; }
    catch { return false; }
  });
  const containerRef = useRef<HTMLDivElement | null>(null);
  const scrollAreaRef = useRef<HTMLDivElement | null>(null);
  // Zone de lecture : elle est recréée après un « Impossible de charger » suivi d'un nouvel essai.
  // Les gestes (pincement, glissement) doivent alors être rebranchés sur la nouvelle zone — avant,
  // ils restaient sur l'ancienne : zoom et glissement ne répondaient plus.
  const [areaEl, setAreaEl] = useState<HTMLDivElement | null>(null);
  const setScrollArea = useCallback((el: HTMLDivElement | null) => {
    scrollAreaRef.current = el;
    setAreaEl(el);
  }, []);
  const pageNativeWidthRef = useRef<number | null>(null);
  // Zoom tactile : état courant du geste, sans re-rendu React à chaque mouvement de doigt.
  const frontElRef = useRef<HTMLDivElement | null>(null);
  const zoomLabelRef = useRef<HTMLSpanElement | null>(null);
  const viewRef = useRef<View>(IDENTITY);
  const gestureRef = useRef<Gesture | null>(null);
  const pendingReadyRef = useRef<number | null>(null);
  const anchorRef = useRef<{ left: number; top: number } | null>(null);
  const keepViewRef = useRef(false);
  const layerSeqRef = useRef(0);
  const frontIdRef = useRef(frontId);
  frontIdRef.current = frontId;
  const scaleRef = useRef(scale);
  scaleRef.current = scale;
  const fitRef = useRef(fitScale);
  fitRef.current = fitScale;
  const userZoomedRef = useRef(userZoomed);
  userZoomedRef.current = userZoomed;
  // Glissement pour tourner les pages : enveloppe déplacée sous le doigt (indépendante du zoom).
  const swipeElRef = useRef<HTMLDivElement | null>(null);
  const swipeBusyRef = useRef(false);
  const slideInRef = useRef<{ dir: number; timer: ReturnType<typeof setTimeout> } | null>(null);
  const numPagesRef = useRef(numPages);
  numPagesRef.current = numPages;
  const currentPageRef = useRef(currentPage);
  currentPageRef.current = currentPage;
  const onPageChangeRef = useRef(onPageChange);
  onPageChangeRef.current = onPageChange;
  const heightLockTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Pending scroll position to restore after the page renders (read once on mount)
  const pendingScrollRef = useRef<{ top: number; left: number } | null>((() => {
    try {
      const raw = localStorage.getItem(`${SCROLL_PREF_PREFIX}${stablePdfKey(fileUrl)}`);
      if (!raw) return null;
      const [t, l] = raw.split("|").map((x) => parseInt(x, 10));
      if (Number.isFinite(t) && Number.isFinite(l)) return { top: t, left: l };
    } catch { /* ignore */ }
    return null;
  })());
  // Source du document, choisie une seule fois avant le premier affichage (jamais échangée ensuite,
  // pour éviter un double chargement) : la copie gardée sur l'appareil si elle existe (ouverture
  // quasi instantanée, et lecture hors connexion), sinon le fichier en ligne, lu par morceaux.
  const resolvedUrl = fileUrl;
  const [sourceAttempt, setSourceAttempt] = useState(0);
  const [documentSource, setDocumentSource] = useState<
    { url: string; withCredentials: boolean } | { data: Uint8Array } | PdfRangeSource | null
  >(null);
  const fromNetworkRef = useRef(false);
  const remoteSizeRef = useRef<number | null>(null);
  useEffect(() => {
    let cancelled = false;
    let opened: PdfRangeSource | null = null;
    const setup = new AbortController();
    setDocumentSource(null);
    // Nouveau lien (ex. lien Premium renouvelé) : on efface l'erreur précédente et on recharge.
    setError(false);
    setLoading(true);
    (async () => {
      // 1. Copie gardée sur l'appareil (quelques millisecondes ; au-delà de 400 ms on n'attend pas).
      const cached = await Promise.race([
        readCachedPdf(fileUrl),
        new Promise<null>((r) => window.setTimeout(() => r(null), 400)),
      ]);
      if (cancelled) return;
      if (cached) {
        fromNetworkRef.current = false;
        setDocumentSource({ data: cached });
        return;
      }
      // 2. En ligne, par morceaux : seule la page affichée est téléchargée (voir pdf-range.ts).
      fromNetworkRef.current = true;
      opened = await openPdfRangeSource(fileUrl, () => {
        if (cancelled) return;
        setError(true);
        setLoading(false);
      }, setup.signal);
      if (cancelled) { opened?.range.abort(); return; }
      if (opened) {
        remoteSizeRef.current = opened.length;
        setDocumentSource(opened);
        return;
      }
      // 3. Secours : chargement classique (comme avant).
      remoteSizeRef.current = null;
      setDocumentSource({ url: fileUrl, withCredentials: false });
    })();
    return () => { cancelled = true; setup.abort(); opened?.range.abort(); };
  }, [fileUrl, sourceAttempt]);

  // Une fois la première page affichée, garde une copie du PDF pour les prochaines ouvertures
  // (téléchargement en arrière-plan, après coup, pour ne pas ralentir l'affichage). Pas pour les
  // très gros fichiers (> 25 Mo) : trop coûteux en données mobiles ; seules les pages lues restent
  // alors dans le cache du navigateur.
  const copyScheduledRef = useRef(false);
  const scheduleOfflineCopy = useCallback(() => {
    if (copyScheduledRef.current || !fromNetworkRef.current) return;
    if (remoteSizeRef.current !== null && remoteSizeRef.current > MAX_OFFLINE_COPY_BYTES) return;
    copyScheduledRef.current = true;
    window.setTimeout(() => { void storePdfInCache(fileUrl); }, 2000);
  }, [fileUrl]);

  // pdf.js options: enable range/stream so pages render before the full file is downloaded,
  // and ship cMap + standard fonts from the CDN to avoid missing-glyph warnings/retries.
  const pdfOptions = useMemo(() => ({
    cMapUrl: PDF_CMAP_URL,
    cMapPacked: true,
    standardFontDataUrl: PDF_STANDARD_FONTS_URL,
    disableAutoFetch: true,   // don't prefetch the entire PDF up front
    rangeChunkSize: 262_144,  // morceaux de 256 Ko : environ une page scannée par demande
    disableStream: false,     // allow chunked streaming as the user navigates
    isEvalSupported: false,
  }), []);

  // Render at the device's actual pixel ratio (capped at 3) so text stays crisp,
  // especially on high-DPI phones where the previous 1.25 cap caused visible blur.
  const canvasDpr = useMemo(
    () => Math.min(typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1, 3),
    [],
  );

  // À fort zoom, réduit la densité de pixels pour que le canvas reste sous la limite des téléphones.
  const dprForScale = useCallback((s: number) => {
    if (!nativeSize) return canvasDpr;
    const area = nativeSize.w * s * nativeSize.h * s;
    if (area <= 0) return canvasDpr;
    return Math.max(1, Math.min(canvasDpr, Math.sqrt(MAX_CANVAS_PIXELS / area)));
  }, [canvasDpr, nativeSize]);

  const minScale = useCallback(() => fitRef.current ?? 0.3, []);
  const maxScale = useCallback(() => (fitRef.current ?? 1) * MAX_ZOOM, []);
  const formatZoom = useCallback((s: number) => `${Math.round((s / (fitRef.current || s)) * 100)}%`, []);

  // Applique le zoom visuel en cours (transformation GPU) à la page affichée.
  const applyView = useCallback((v: View) => {
    viewRef.current = v;
    const el = frontElRef.current;
    if (el) {
      const idle = v.r === 1 && v.dx === 0 && v.dy === 0;
      el.style.transform = idle ? "" : `translate3d(${v.dx}px, ${v.dy}px, 0) scale(${v.r})`;
      if (idle) el.style.willChange = "";
    }
    if (zoomLabelRef.current) zoomLabelRef.current.textContent = formatZoom(scaleRef.current * v.r);
  }, [formatZoom]);

  // Changement d'échelle direct (ajustement à la largeur, rotation…) : abandonne tout zoom en cours.
  const setScale = useCallback((update: number | ((s: number) => number)) => {
    const current = scaleRef.current;
    const s = typeof update === "function" ? update(current) : update;
    if (Math.abs(s - current) < 1e-3) return; // rien à changer : ne pas interrompre un zoom en cours
    pendingReadyRef.current = null;
    keepViewRef.current = false;
    applyView(IDENTITY);
    setLayers((ls) => {
      const f = ls.find((l) => l.id === frontIdRef.current) ?? ls[0];
      return [{ ...f, scale: s }];
    });
  }, [applyView]);

  // Calcule la vue pour un geste : le point d0/m0 du début reste sous les doigts (zoom autour du pincement).
  const viewFor = useCallback((g: Gesture, q: number, m: { x: number; y: number }): View => {
    const s0 = scaleRef.current;
    const lo = (minScale() * PINCH_UNDERSHOOT) / s0;
    const hi = maxScale() / s0;
    const r = Math.min(hi, Math.max(lo, g.base.r * q));
    const k = r / g.base.r;
    return {
      r,
      dx: m.x - g.L + k * (g.L + g.base.dx - g.m0.x),
      dy: m.y - g.T + k * (g.T + g.base.dy - g.m0.y),
    };
  }, [minScale, maxScale]);

  const beginGesture = useCallback((m: { x: number; y: number }, d0 = 1): Gesture | null => {
    const el = frontElRef.current;
    if (!el) return null;
    const base = { ...viewRef.current };
    const rect = el.getBoundingClientRect();
    el.style.transition = "";
    el.style.willChange = "transform";
    return { d0: d0 || 1, m0: m, base, L: rect.left - base.dx, T: rect.top - base.dy };
  }, []);

  // Fin de geste : redessine la page nette à la nouvelle échelle (dans un calque caché).
  const commitView = useCallback(() => {
    pendingReadyRef.current = null;
    const v = viewRef.current;
    const s0 = scaleRef.current;
    let target = Math.min(maxScale(), Math.max(minScale(), s0 * v.r));
    const fit = fitRef.current;
    const atFit = fit ? Math.abs(target - fit) / fit < 0.03 : false;
    if (fit && atFit) target = fit;
    if (Math.abs(target - s0) < 1e-3) {
      // Aucun changement d'échelle : un éventuel déplacement à deux doigts devient un défilement.
      const area = scrollAreaRef.current;
      if (area && (v.dx || v.dy)) {
        area.scrollLeft -= v.dx;
        area.scrollTop -= v.dy;
      }
      applyView(IDENTITY);
      setLayers((ls) => ls.filter((l) => l.id === frontIdRef.current));
      return;
    }
    setUserZoomed(!atFit);
    userZoomedRef.current = !atFit;
    const id = ++layerSeqRef.current;
    setLayers((ls) => {
      const f = ls.find((l) => l.id === frontIdRef.current) ?? ls[0];
      return [f, { id, scale: target }];
    });
  }, [applyView, minScale, maxScale]);

  // Le calque caché est prêt : il remplace la page affichée, à la même position à l'écran.
  const promoteLayer = useCallback((id: number) => {
    keepViewRef.current = false;
    const el = frontElRef.current;
    const rect = el?.getBoundingClientRect();
    anchorRef.current = rect ? { left: rect.left, top: rect.top } : null;
    viewRef.current = IDENTITY;
    setFrontId(id);
    setLayers((ls) => ls.filter((l) => l.id === id));
  }, []);

  const onLayerRendered = useCallback((id: number) => {
    if (id === frontIdRef.current) return;
    if (gestureRef.current) {
      pendingReadyRef.current = id; // ne pas basculer au milieu d'un geste
      return;
    }
    promoteLayer(id);
  }, [promoteLayer]);

  useLayoutEffect(() => {
    const el = frontElRef.current;
    const area = scrollAreaRef.current;
    // Passage plein écran en cours : la page garde sa mise à l'échelle GPU jusqu'à l'échange de calque.
    if (keepViewRef.current) {
      if (zoomLabelRef.current) zoomLabelRef.current.textContent = formatZoom(scaleRef.current);
      return;
    }
    if (el) {
      el.style.transform = "";
      el.style.transition = "";
      el.style.willChange = "";
    }
    const anchor = anchorRef.current;
    anchorRef.current = null;
    if (el && area && anchor) {
      const rect = el.getBoundingClientRect();
      area.scrollLeft += rect.left - anchor.left;
      area.scrollTop += rect.top - anchor.top;
    }
    if (zoomLabelRef.current) zoomLabelRef.current.textContent = formatZoom(scaleRef.current);
  }, [frontId, scale, fitScale, formatZoom]);

  // Zoom animé vers une échelle donnée, autour d'un point de l'écran (double-tapotement, boutons).
  const animateZoomTo = useCallback((target: number, x: number, y: number) => {
    const el = frontElRef.current;
    const g = beginGesture({ x, y });
    if (!el || !g) return;
    const q = target / (scaleRef.current * g.base.r);
    el.style.transition = "transform 180ms ease-out";
    applyView(viewFor(g, q, { x, y }));
    window.setTimeout(() => {
      el.style.transition = "";
      commitView();
    }, 190);
  }, [applyView, beginGesture, commitView, viewFor]);

  const overflowTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const setSwipeStyle = useCallback((x: number, opacity: number, transition: string, settleMs = 0) => {
    const el = swipeElRef.current;
    if (!el) return;
    el.style.transition = transition;
    el.style.transform = x === 0 ? "" : `translate3d(${x}px, 0, 0)`;
    el.style.opacity = opacity === 1 ? "" : String(opacity);
    // Page non agrandie : la page déplacée ne doit pas faire apparaître une barre de défilement
    // horizontale (le lecteur grandirait de quelques pixels). Rétablie une fois la page revenue en place.
    const area = scrollAreaRef.current;
    if (!area) return;
    if (overflowTimerRef.current) { clearTimeout(overflowTimerRef.current); overflowTimerRef.current = null; }
    const zoomed = fitRef.current !== null && scaleRef.current * viewRef.current.r > fitRef.current * 1.01;
    if (x !== 0 || opacity !== 1) {
      if (!zoomed) area.style.overflowX = "hidden";
    } else if (settleMs > 0) {
      overflowTimerRef.current = setTimeout(() => { area.style.overflowX = ""; overflowTimerRef.current = null; }, settleMs);
    } else {
      area.style.overflowX = "";
    }
  }, []);

  // Changement de page : l'ancienne page disparaît avant que la nouvelle soit dessinée. Hors plein
  // écran, le lecteur rapetisserait un instant et tout le texte en dessous sauterait ; on garde donc
  // sa hauteur jusqu'au dessin de la nouvelle page (2 s au plus).
  const releaseHeightLock = useCallback(() => {
    if (heightLockTimerRef.current) { clearTimeout(heightLockTimerRef.current); heightLockTimerRef.current = null; }
    const el = swipeElRef.current;
    if (el) el.style.minHeight = "";
  }, []);
  const lockHeight = useCallback(() => {
    const el = swipeElRef.current;
    if (!el) return;
    el.style.minHeight = `${el.offsetHeight}px`;
    if (heightLockTimerRef.current) clearTimeout(heightLockTimerRef.current);
    heightLockTimerRef.current = setTimeout(releaseHeightLock, 2000);
  }, [releaseHeightLock]);
  useEffect(() => releaseHeightLock, [releaseHeightLock]);

  // Nouvelle page dessinée après un glissement : elle entre par le côté opposé au geste.
  const finishSlideIn = useCallback(() => {
    const pending = slideInRef.current;
    if (!pending) return;
    slideInRef.current = null;
    clearTimeout(pending.timer);
    const el = swipeElRef.current;
    if (el) {
      setSwipeStyle(-pending.dir * Math.min(120, el.clientWidth * 0.3), 0, "none");
      void el.offsetWidth; // applique la position de départ avant l'animation
      setSwipeStyle(0, 1, `transform ${SWIPE_IN_MS}ms cubic-bezier(0.2, 0.8, 0.2, 1), opacity ${SWIPE_IN_MS}ms ease-out`, SWIPE_IN_MS + 30);
    }
    window.setTimeout(() => { swipeBusyRef.current = false; }, SWIPE_IN_MS);
  }, [setSwipeStyle]);

  const viewCenter = useCallback(() => {
    const rect = scrollAreaRef.current?.getBoundingClientRect();
    return rect ? { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 } : { x: 0, y: 0 };
  }, []);

  // Gestes tactiles : pincement à deux doigts, double-tapotement ; le glissement à un doigt reste natif.
  useEffect(() => {
    const area = scrollAreaRef.current;
    if (!area) return;
    const dist = (a: Touch, b: Touch) => Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
    const mid = (a: Touch, b: Touch) => ({ x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2 });
    let tap: { x: number; y: number; t: number; moved: boolean } | null = null;
    let lastTap: { x: number; y: number; t: number } | null = null;

    const startPinch = (e: TouchEvent) => {
      const [a, b] = [e.touches[0], e.touches[1]];
      gestureRef.current = beginGesture(mid(a, b), dist(a, b));
    };
    const onStart = (e: TouchEvent) => {
      if (e.touches.length >= 2) {
        if (e.cancelable) e.preventDefault();
        tap = null;
        lastTap = null;
        startPinch(e);
      } else if (e.touches.length === 1) {
        const t = e.touches[0];
        tap = { x: t.clientX, y: t.clientY, t: performance.now(), moved: false };
      }
    };
    const onMove = (e: TouchEvent) => {
      const g = gestureRef.current;
      if (g && e.touches.length >= 2) {
        if (e.cancelable) e.preventDefault();
        const [a, b] = [e.touches[0], e.touches[1]];
        applyView(viewFor(g, dist(a, b) / g.d0, mid(a, b)));
        return;
      }
      if (tap && e.touches.length === 1) {
        const t = e.touches[0];
        if (Math.hypot(t.clientX - tap.x, t.clientY - tap.y) > 10) tap.moved = true;
      }
    };
    const onEnd = (e: TouchEvent) => {
      if (gestureRef.current) {
        if (e.touches.length >= 2) { startPinch(e); return; }
        gestureRef.current = null;
        tap = null;
        commitView();
        return;
      }
      if (tap && !tap.moved && e.touches.length === 0 && performance.now() - tap.t < 300) {
        const now = performance.now();
        if (lastTap && now - lastTap.t < DOUBLE_TAP_MS && Math.hypot(tap.x - lastTap.x, tap.y - lastTap.y) < 40) {
          if (e.cancelable) e.preventDefault();
          lastTap = null;
          const s = scaleRef.current * viewRef.current.r;
          const fit = fitRef.current ?? s;
          animateZoomTo(s / fit < 1.5 ? fit * 2 : fit, tap.x, tap.y);
        } else {
          lastTap = { x: tap.x, y: tap.y, t: now };
        }
      }
      tap = null;
    };

    // Ordinateur : pincement du pavé tactile (ou Ctrl + molette) autour du pointeur.
    let wheelGesture: { g: Gesture; q: number } | null = null;
    let wheelTimer: ReturnType<typeof setTimeout> | null = null;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      const m = { x: e.clientX, y: e.clientY };
      if (!wheelGesture) {
        const g = beginGesture(m);
        if (!g) return;
        wheelGesture = { g, q: 1 };
        gestureRef.current = g;
      }
      wheelGesture.q *= Math.exp(-e.deltaY * 0.01);
      applyView(viewFor(wheelGesture.g, wheelGesture.q, m));
      if (wheelTimer) clearTimeout(wheelTimer);
      wheelTimer = setTimeout(() => {
        wheelGesture = null;
        gestureRef.current = null;
        commitView();
      }, 200);
    };

    area.addEventListener("touchstart", onStart, { passive: false });
    area.addEventListener("touchmove", onMove, { passive: false });
    area.addEventListener("touchend", onEnd, { passive: false });
    area.addEventListener("touchcancel", onEnd, { passive: false });
    area.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      area.removeEventListener("touchstart", onStart);
      area.removeEventListener("touchmove", onMove);
      area.removeEventListener("touchend", onEnd);
      area.removeEventListener("touchcancel", onEnd);
      area.removeEventListener("wheel", onWheel);
      if (wheelTimer) clearTimeout(wheelTimer);
    };
  }, [animateZoomTo, applyView, beginGesture, commitView, viewFor, areaEl]);

  // Tourner les pages d'un glissement horizontal à un doigt (comme une liseuse). Écouteurs séparés :
  // le zoom à deux doigts et le double-tapotement ci-dessus ne sont pas modifiés. Dès qu'un deuxième
  // doigt touche l'écran, le glissement est abandonné et le zoom garde la main.
  useEffect(() => {
    const area = scrollAreaRef.current;
    if (!area) return;
    type Swipe = {
      x0: number; y0: number; t0: number;
      lock: "h" | "v" | null;
      // Page agrandie : on ne tourne la page que si le document est déjà au bord dans le sens du geste.
      edgeNext: boolean; edgePrev: boolean;
      dx: number; blocked: boolean;
    };
    let s: Swipe | null = null;
    let outTimer: ReturnType<typeof setTimeout> | null = null;

    const springBack = () => setSwipeStyle(0, 1, `transform ${SWIPE_BACK_MS}ms ease-out, opacity ${SWIPE_BACK_MS}ms ease-out`, SWIPE_BACK_MS + 30);
    const cancel = () => {
      if (s?.lock === "h") springBack();
      s = null;
    };

    const onStart = (e: TouchEvent) => {
      if (e.touches.length !== 1 || gestureRef.current || swipeBusyRef.current) { cancel(); return; }
      const t = e.touches[0];
      const maxLeft = area.scrollWidth - area.clientWidth;
      const overflow = maxLeft > 2;
      s = {
        x0: t.clientX, y0: t.clientY, t0: performance.now(), lock: null,
        edgeNext: !overflow || area.scrollLeft >= maxLeft - 2,
        edgePrev: !overflow || area.scrollLeft <= 2,
        dx: 0, blocked: false,
      };
    };
    const onMove = (e: TouchEvent) => {
      if (!s) return;
      if (e.touches.length !== 1 || gestureRef.current) { cancel(); return; }
      const t = e.touches[0];
      const dx = t.clientX - s.x0;
      const dy = t.clientY - s.y0;
      if (s.lock === null) {
        if (Math.hypot(dx, dy) < 10) return;
        const horizontal = Math.abs(dx) > Math.abs(dy) * 1.2;
        const allowed = dx < 0 ? s.edgeNext : s.edgePrev;
        s.lock = horizontal && allowed ? "h" : "v";
      }
      if (s.lock !== "h") return;
      if (e.cancelable) e.preventDefault();
      const page = currentPageRef.current;
      s.blocked = (dx < 0 && page >= numPagesRef.current) || (dx > 0 && page <= 1);
      s.dx = dx;
      // En première / dernière page : la page résiste sous le doigt puis revient.
      setSwipeStyle(s.blocked ? dx * 0.25 : dx, 1, "none");
    };
    const onEnd = (e: TouchEvent) => {
      if (!s) return;
      const cur = s;
      s = null;
      if (cur.lock !== "h") return;
      if (e.touches.length > 0) { springBack(); return; }
      const dt = Math.max(1, performance.now() - cur.t0);
      const dist = Math.abs(cur.dx);
      // Aperçu : glisser vers la page suivante après la dernière page ouvre le panneau de fin.
      if (cur.blocked && cur.dx < 0 && endPanelRef.current && dist > SWIPE_MIN_PX) { springBack(); setShowEnd(true); return; }
      const commit = !cur.blocked && (dist > SWIPE_MIN_PX || (dist > 25 && dist / dt > 0.4));
      if (!commit) { springBack(); return; }
      // Validé : la page sort du côté du geste, la suivante entre par l'autre côté une fois dessinée.
      const dir = cur.dx < 0 ? -1 : 1;
      swipeBusyRef.current = true;
      setSwipeStyle(dir * area.clientWidth, 0, `transform ${SWIPE_OUT_MS}ms ease-in, opacity ${SWIPE_OUT_MS}ms ease-in`);
      outTimer = setTimeout(() => {
        outTimer = null;
        slideInRef.current = { dir, timer: setTimeout(finishSlideIn, 900) };
        lockHeight();
        const p = currentPageRef.current;
        const next = dir < 0 ? Math.min(numPagesRef.current, p + 1) : Math.max(1, p - 1);
        setCurrentPage(next);
        onPageChangeRef.current?.(next);
      }, SWIPE_OUT_MS);
    };

    area.addEventListener("touchstart", onStart, { passive: true });
    area.addEventListener("touchmove", onMove, { passive: false });
    area.addEventListener("touchend", onEnd, { passive: true });
    area.addEventListener("touchcancel", onEnd, { passive: true });
    return () => {
      area.removeEventListener("touchstart", onStart);
      area.removeEventListener("touchmove", onMove);
      area.removeEventListener("touchend", onEnd);
      area.removeEventListener("touchcancel", onEnd);
      if (outTimer) clearTimeout(outTimer);
      if (slideInRef.current) clearTimeout(slideInRef.current.timer);
      slideInRef.current = null;
      swipeBusyRef.current = false;
    };
  }, [finishSlideIn, lockHeight, setSwipeStyle, areaEl]);

  // Compute a "fit-to-width" scale based on the visible container and the page's
  // native width. Re-runs on resize, fullscreen toggle, and orientation changes.
  const recomputeFitScale = useCallback(() => {
    const el = scrollAreaRef.current;
    const native = pageNativeWidthRef.current;
    if (!el || !native) return;
    // Leave a small horizontal padding so the page doesn't touch the edges.
    const available = Math.max(0, el.clientWidth - 16);
    if (available <= 0) return;
    const next = Math.max(0.3, Math.min(2.5, available / native));
    // Pendant un zoom, une barre de défilement qui apparaît change à peine la largeur : on ignore ce
    // micro-écart pour ne pas recalculer (et interrompre) le zoom.
    if (fitRef.current && Math.abs(next - fitRef.current) / fitRef.current < 0.02 && userZoomedRef.current) return;
    setFitScale(next);
    fitRef.current = next;
    // Entrée / sortie du plein écran : la page affichée est mise tout de suite à la bonne taille par le
    // GPU, et la version nette est dessinée dans un calque caché puis échangée (comme après un zoom).
    // Avant, la page était redessinée sur place : elle disparaissait un instant (« flash »).
    if (fsResizeRef.current && frontElRef.current && !gestureRef.current) {
      fsResizeRef.current = false;
      const s0 = scaleRef.current;
      const target = userZoomedRef.current ? Math.min(next * MAX_ZOOM, Math.max(next, s0)) : next;
      if (Math.abs(target - s0) < 1e-3) return;
      // Garde la page centrée pendant l'échange (sa boîte garde encore l'ancienne largeur).
      const area = scrollAreaRef.current;
      const box = frontElRef.current.getBoundingClientRect();
      const width = box.width * (target / s0);
      const dx = area && width < area.clientWidth ? area.getBoundingClientRect().left + (area.clientWidth - width) / 2 - box.left : 0;
      pendingReadyRef.current = null;
      keepViewRef.current = true;
      applyView({ r: target / s0, dx, dy: 0 });
      const id = ++layerSeqRef.current;
      setLayers((ls) => {
        const f = ls.find((l) => l.id === frontIdRef.current) ?? ls[0];
        return [f, { id, scale: target }];
      });
      return;
    }
    // 100 % = ajusté à la largeur ; un zoom enregistré reste entre 100 % et 400 %.
    setScale((prev) => (userZoomedRef.current ? Math.min(next * MAX_ZOOM, Math.max(next, prev)) : next));
  }, [setScale, applyView]);

  useEffect(() => {
    const onResize = () => recomputeFitScale();
    window.addEventListener("resize", onResize);
    window.addEventListener("orientationchange", onResize);
    return () => {
      window.removeEventListener("resize", onResize);
      window.removeEventListener("orientationchange", onResize);
    };
  }, [recomputeFitScale]);

  const fsResizeRef = useRef(false);
  const fsFirstRef = useRef(true);
  // useLayoutEffect (et non useEffect) : la page doit être remise à la bonne taille AVANT que l'écran
  // soit redessiné. Avec useEffect, le téléphone affichait d'abord une image de la page encore à la
  // taille du plein écran (le « flash » à la sortie), puis la corrigeait.
  useLayoutEffect(() => {
    if (fsFirstRef.current) { fsFirstRef.current = false; recomputeFitScale(); return; }
    fsResizeRef.current = true;
    recomputeFitScale();
    // Si rien n'a changé d'échelle, le drapeau ne doit pas s'appliquer à un recalcul ultérieur.
    fsResizeRef.current = false;
  }, [isFullscreen, recomputeFitScale]);

  // Persist current page locally on every change
  useEffect(() => {
    try {
      if (currentPage > 1) localStorage.setItem(pageKey, String(currentPage));
      else localStorage.removeItem(pageKey);
    } catch { /* ignore */ }
  }, [currentPage, pageKey]);

  // Persist zoom level (only when the user explicitly zoomed, not fit-to-width)
  useEffect(() => {
    try {
      if (userZoomed) localStorage.setItem(zoomKey, String(scale));
      else localStorage.removeItem(zoomKey);
    } catch { /* ignore */ }
  }, [scale, userZoomed, zoomKey]);

  // Persist scroll position (debounced) and restore once content is ready
  useEffect(() => {
    const el = scrollAreaRef.current;
    if (!el) return;
    let saveTimer: ReturnType<typeof setTimeout> | null = null;
    const onScroll = () => {
      if (saveTimer) clearTimeout(saveTimer);
      saveTimer = setTimeout(() => {
        try {
          const top = el.scrollTop;
          const left = el.scrollLeft;
          if (top > 0 || left > 0) localStorage.setItem(scrollKey, `${top}|${left}`);
          else localStorage.removeItem(scrollKey);
        } catch { /* ignore */ }
      }, 300);
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      el.removeEventListener("scroll", onScroll);
      if (saveTimer) clearTimeout(saveTimer);
    };
  }, [scrollKey, areaEl]);

  // Restore saved scroll position only once on initial viewer mount.
  useEffect(() => {
    if (loading || currentPage !== initialResolvedPage) return;
    const target = pendingScrollRef.current;
    if (!target) return;
    const el = scrollAreaRef.current;
    if (!el) return;
    // Wait two frames so the canvas has been laid out at its full size.
    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        el.scrollTo({ top: target.top, left: target.left, behavior: "auto" });
        pendingScrollRef.current = null;
      });
    });
    return () => { cancelAnimationFrame(raf1); cancelAnimationFrame(raf2); };
  }, [currentPage, initialResolvedPage, loading]);


  // Signale la page affichée (suivi des pages lues) : uniquement une fois le document chargé.
  const onDisplayedPageRef = useRef(onDisplayedPage);
  onDisplayedPageRef.current = onDisplayedPage;
  useEffect(() => {
    onDisplayedPageRef.current?.(!loading && !error && numPages > 0 ? currentPage : 0);
  }, [currentPage, loading, error, numPages]);

  // Sync with initialPage when it changes (e.g. from DB fetch)
  useEffect(() => {
    if (initialPage && initialPage > 1) {
      setCurrentPage(initialPage);
    }
  }, [initialPage]);

  // Changement de page : abandonne un redessin en attente de l'ancienne page et repart du haut
  // de la nouvelle page (le niveau de zoom est conservé).
  const shownPageRef = useRef(currentPage);
  useEffect(() => {
    pendingReadyRef.current = null;
    keepViewRef.current = false;
    setLayers((ls) => (ls.length > 1 ? ls.filter((l) => l.id === frontIdRef.current) : ls));
    applyView(IDENTITY);
    if (shownPageRef.current !== currentPage) {
      shownPageRef.current = currentPage;
      scrollAreaRef.current?.scrollTo({ top: 0, left: 0, behavior: "auto" });
    }
  }, [currentPage, applyView]);

  const toggleAutoFullscreen = useCallback(() => {
    setAutoFullscreenDisabled((prev) => {
      const next = !prev;
      try {
        if (next) {
          localStorage.setItem(autoDisabledKey, "1");
          // Also clear any stored "should restore" flag so it doesn't fire next time
          localStorage.removeItem(prefKey);
        } else {
          localStorage.removeItem(autoDisabledKey);
        }
      } catch { /* ignore */ }
      if (next) setNeedsFullscreenGesture(false);
      return next;
    });
  }, [autoDisabledKey, prefKey]);

  // Plein écran « de secours » (iPhone : Safari et Chrome refusent requestFullscreen sur un élément) :
  // le lecteur passe en position fixe par-dessus le site. La classe sur <html> neutralise le
  // transform de .page-transition-root (sinon le lecteur s'accroche à la page entière au lieu de
  // l'écran : longue zone blanche) et bloque le défilement du site derrière (flèche « remonter »).
  // Même raison : classe ajoutée / retirée avant l'affichage de l'image suivante.
  useLayoutEffect(() => {
    if (!isFullscreen || document.fullscreenElement) return;
    const html = document.documentElement;
    html.classList.add("kmg-reader-fullscreen");
    return () => html.classList.remove("kmg-reader-fullscreen");
  }, [isFullscreen]);

  // Bouton « retour » du téléphone (ou du navigateur) en plein écran : il QUITTE le plein écran et
  // ramène exactement à l'endroit de la page où l'on était, au lieu de quitter la page / remonter en haut.
  // L'entrée en plein écran ajoute une étape dans l'historique ; la sortie (retour, bouton Quitter,
  // Échap) la retire et restaure la position de défilement mémorisée.
  const fsHistoryRef = useRef(false);
  const fsScrollRef = useRef(0);
  const restorePageScroll = useCallback(() => {
    const y = fsScrollRef.current;
    const go = () => window.scrollTo({ top: y, left: 0, behavior: "instant" as ScrollBehavior });
    requestAnimationFrame(() => requestAnimationFrame(go));
    window.setTimeout(go, 250);
  }, []);
  useEffect(() => {
    if (isFullscreen && !fsHistoryRef.current) {
      fsScrollRef.current = window.scrollY;
      try {
        window.history.pushState({ ...(window.history.state ?? {}), kmgReaderFs: true }, "");
        fsHistoryRef.current = true;
      } catch { /* historique indisponible : comportement d'avant */ }
    } else if (!isFullscreen && fsHistoryRef.current) {
      // Sortie par « Quitter » ou Échap : on retire l'étape ajoutée (sans quitter la page).
      fsHistoryRef.current = false;
      if ((window.history.state as { kmgReaderFs?: boolean } | null)?.kmgReaderFs) window.history.back();
      restorePageScroll();
    }
  }, [isFullscreen, restorePageScroll]);
  useEffect(() => {
    const onPop = () => {
      if (!fsHistoryRef.current) return;
      fsHistoryRef.current = false;
      if (document.fullscreenElement && document.exitFullscreen) void document.exitFullscreen().catch(() => undefined);
      setIsFullscreen(false);
      try { localStorage.removeItem(prefKey); } catch { /* ignore */ }
      restorePageScroll();
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [prefKey, restorePageScroll]);

  // Track native fullscreen state (handles ESC key) & persist preference per document
  useEffect(() => {
    const handler = () => {
      const active = !!document.fullscreenElement;
      setIsFullscreen(active);
      try {
        if (active) localStorage.setItem(prefKey, "1");
        else localStorage.removeItem(prefKey);
      } catch {
        // ignore storage errors
      }
    };
    document.addEventListener("fullscreenchange", handler);
    return () => document.removeEventListener("fullscreenchange", handler);
  }, [prefKey]);

  const enterFullscreen = useCallback(async () => {
    if (document.fullscreenElement || !containerRef.current?.requestFullscreen) return false;
    try {
      await containerRef.current.requestFullscreen();
      setIsFullscreen(true);
      setNeedsFullscreenGesture(false);
      return true;
    } catch {
      return false;
    }
  }, []);

  // Auto-restore fullscreen preference for this document once loaded
  useEffect(() => {
    if (loading || autoFullscreenDisabled) return;
    let stored: string | null = null;
    try {
      stored = localStorage.getItem(prefKey);
    } catch {
      stored = null;
    }
    if (stored !== "1" || document.fullscreenElement) return;
    enterFullscreen().then((ok) => {
      if (!ok) setNeedsFullscreenGesture(true);
    });
  }, [loading, prefKey, enterFullscreen, autoFullscreenDisabled]);

  // If the browser blocked auto fullscreen (needs gesture), retry on first tap in the viewer
  useEffect(() => {
    if (!needsFullscreenGesture) return;
    const el = containerRef.current;
    if (!el) return;
    const handler = () => { enterFullscreen(); };
    el.addEventListener("pointerdown", handler, { once: true });
    return () => el.removeEventListener("pointerdown", handler);
  }, [needsFullscreenGesture, enterFullscreen]);

  const onDocumentLoadSuccess = useCallback(({ numPages }: { numPages: number }) => {
    setNumPages(numPages);
    setLoading(false);
  }, []);

  const onDocumentLoadError = useCallback(() => {
    setError(true);
    setLoading(false);
  }, []);

  const goToPrev = () => {
    if (showEnd) { setShowEnd(false); return; }
    if (currentPage > 1) lockHeight();
    const next = Math.max(1, currentPageRef.current - 1);
    setCurrentPage(next);
    onPageChange?.(next);
  };
  const goToNext = () => {
    if (endPanel && numPages > 0 && currentPageRef.current >= numPages) { setShowEnd(true); return; }
    if (currentPage < numPages) lockHeight();
    const next = Math.min(numPages, currentPageRef.current + 1);
    setCurrentPage(next);
    onPageChange?.(next);
  };
  // Aller à une page demandée de l'extérieur (note, signet). Le panneau des notes se referme sur
  // téléphone pour laisser voir la page ; sur grand écran il reste ouvert.
  const [notesOpen, setNotesOpen] = useState(false);
  const lastJumpSeqRef = useRef<number | null>(jumpRequest?.seq ?? null);
  useEffect(() => {
    if (!jumpRequest || jumpRequest.seq === lastJumpSeqRef.current) return;
    lastJumpSeqRef.current = jumpRequest.seq;
    const max = numPagesRef.current || jumpRequest.page;
    const target = Math.min(Math.max(1, jumpRequest.page), max);
    setShowEnd(false);
    if (target !== currentPageRef.current) {
      lockHeight();
      setCurrentPage(target);
      onPageChangeRef.current?.(target);
    }
    if (typeof window !== "undefined" && window.innerWidth < 640) setNotesOpen(false);
  }, [jumpRequest, lockHeight]);
  const pageBookmarked = !!bookmarkedPages?.includes(currentPage);

  const zoomIn = () => { const c = viewCenter(); animateZoomTo(Math.min(maxScale(), scale * 1.25), c.x, c.y); };
  const zoomOut = () => { const c = viewCenter(); animateZoomTo(Math.max(minScale(), scale / 1.25), c.x, c.y); };
  const resetZoom = () => {
    if (!fitScale) return;
    const c = viewCenter();
    animateZoomTo(fitScale, c.x, c.y);
  };

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        const ok = await enterFullscreen();
        if (!ok) setIsFullscreen((v) => !v);
        try { localStorage.setItem(prefKey, "1"); } catch { /* ignore */ }
      } else if (document.exitFullscreen) {
        await document.exitFullscreen();
        setIsFullscreen(false);
        try { localStorage.removeItem(prefKey); } catch { /* ignore */ }
      }
    } catch {
      setIsFullscreen((v) => !v);
    }
  };

  const retry = useCallback(() => {
    setError(false);
    setLoading(true);
    // Un contenu déjà transmis au moteur PDF n'est plus réutilisable : on relit la source.
    setSourceAttempt((n) => n + 1);
  }, []);

  const autoRetryRef = useRef(0);
  const onSourceErrorRef = useRef(onSourceError);
  onSourceErrorRef.current = onSourceError;
  useEffect(() => {
    if (!error) return;
    onSourceErrorRef.current?.();
    const onOnline = () => retry();
    window.addEventListener("online", onOnline);
    // Un essai rapide (la copie gardée sur l'appareil suffit souvent), puis un autre plus tard.
    const timer = autoRetryRef.current < 2
      ? window.setTimeout(() => { autoRetryRef.current += 1; retry(); }, autoRetryRef.current === 0 ? 800 : 5000)
      : undefined;
    return () => { window.removeEventListener("online", onOnline); if (timer) window.clearTimeout(timer); };
  }, [error, retry]);
  useEffect(() => { if (!loading && !error) autoRetryRef.current = 0; }, [loading, error]);

  if (error) {
    return (
      <div className="rounded-xl border border-border bg-muted p-8 text-center">
        <AlertCircle className="h-12 w-12 mx-auto mb-4 text-destructive/60" />
        <p className="text-muted-foreground mb-2">Impossible de charger le document.</p>
        <p className="text-xs text-muted-foreground mb-4">Vérifiez votre connexion et réessayez.</p>
        <Button variant="outline" onClick={retry} className="gap-2">
          <RefreshCw className="h-4 w-4" />
          Réessayer
        </Button>
      </div>
    );
  }

  const atMin = fitScale !== null && scale <= fitScale + 1e-3;
  const atMax = fitScale !== null && scale >= fitScale * MAX_ZOOM - 1e-3;

  return (
    <div
      ref={containerRef}
      className={cn(
        "rounded-xl overflow-hidden border border-border bg-muted relative select-none min-w-0 max-w-full",
        isFullscreen && "fixed inset-0 z-[100] rounded-none border-0",
      )}
      style={{
        WebkitUserSelect: "none",
        MozUserSelect: "none" as any,
        msUserSelect: "none" as any,
        userSelect: "none",
        WebkitTouchCallout: "none",
      }}
      onContextMenu={(e) => e.preventDefault()}
      onDragStart={(e) => e.preventDefault()}
    >
      {/* Toolbar */}
      <div className="flex items-center justify-between gap-2 bg-card border-b border-border px-3 py-2 flex-wrap">
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="icon" onClick={goToPrev} disabled={currentPage <= 1} className="h-8 w-7 sm:w-8" aria-label="Page précédente">
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <span className="text-sm text-muted-foreground min-w-[52px] sm:min-w-[70px] text-center">
            {showEnd ? (numPages || "…") : currentPage} / {fullPageCount || numPages || "…"}
          </span>
          <Button variant="ghost" size="icon" onClick={goToNext} disabled={showEnd || (!endPanel && currentPage >= numPages)} className="h-8 w-7 sm:w-8" aria-label="Page suivante">
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
        <div className="flex items-center gap-1 sm:gap-1.5">
          {/* Boutons secondaires : sur téléphone, on zoome en pinçant ou en tapotant deux fois. */}
          <Button variant="ghost" size="icon" onClick={zoomOut} disabled={atMin} className="hidden md:inline-flex h-8 w-8" aria-label="Réduire">
            <ZoomOut className="h-4 w-4" />
          </Button>
          <button
            type="button"
            onClick={resetZoom}
            // Téléphone : masqué pour laisser la place aux boutons Signet et Notes (on y zoome en pinçant,
            // et deux tapotements reviennent à 100 %).
            className="hidden sm:inline-block text-xs text-muted-foreground min-w-[44px] text-center hover:text-foreground transition-colors"
            title="Ajuster à la largeur (pincez ou tapotez deux fois pour zoomer)"
          >
            <span ref={zoomLabelRef} />
          </button>
          <Button variant="ghost" size="icon" onClick={zoomIn} disabled={atMax} className="hidden md:inline-flex h-8 w-8" aria-label="Agrandir">
            <ZoomIn className="h-4 w-4" />
          </Button>
          {onToggleBookmark && (
            <Button
              variant="ghost"
              size="icon"
              onClick={() => onToggleBookmark(currentPage)}
              disabled={loading || error || showEnd}
              className={cn("h-8 w-7 sm:w-8", pageBookmarked && "text-primary")}
              aria-pressed={pageBookmarked}
              aria-label={pageBookmarked ? "Retirer le signet de cette page" : "Marquer cette page"}
              title={pageBookmarked ? "Retirer le signet de cette page" : "Marquer cette page"}
            >
              <Bookmark className="h-4 w-4" fill={pageBookmarked ? "currentColor" : "none"} />
            </Button>
          )}
          {renderNotes && (
            <Button
              variant={notesOpen ? "secondary" : "ghost"}
              size="sm"
              onClick={() => setNotesOpen((o) => !o)}
              className={cn("h-8 gap-1 px-1.5 sm:px-2 relative", hideNotesButtonOnWide && !isFullscreen && "xl:hidden")}
              aria-expanded={notesOpen}
              aria-label="Notes"
              title="Notes et signets"
            >
              <StickyNote className="h-4 w-4" />
              <span className="text-xs hidden sm:inline">Notes</span>
              {!!notesCount && (
                // Pastille posée sur l'icône : ne prend pas de place dans la barre (téléphone 360 px).
                <span className="absolute -top-1 -right-1 sm:static min-w-[16px] h-[16px] rounded-full bg-primary text-primary-foreground text-[9px] leading-[16px] text-center px-1">
                  {notesCount > 99 ? "99+" : notesCount}
                </span>
              )}
            </Button>
          )}
          <Button
            variant={isFullscreen ? "secondary" : "default"}
            size="sm"
            onClick={toggleFullscreen}
            className={cn(
              "h-9 gap-1.5 px-2.5 sm:px-3 font-semibold shadow-lg ring-2 ring-primary/40",
              !isFullscreen && "bg-primary text-primary-foreground hover:bg-primary/90",
            )}
            aria-label={isFullscreen ? "Quitter le plein écran" : "Lire en plein écran"}
            title={isFullscreen ? "Quitter le plein écran" : "Lire en plein écran"}
          >
            {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
            <span className="text-xs font-semibold hidden sm:inline">
              {isFullscreen ? "Quitter" : "Lire en plein écran"}
            </span>
            <span className="text-xs font-semibold sm:hidden">
              {isFullscreen ? "Quitter" : "Plein écran"}
            </span>
          </Button>
        </div>
      </div>

      {/* Fullscreen hint — disappears once fullscreen is active */}
      {!isFullscreen && (
        <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5 px-3 py-1.5 bg-primary/10 border-b border-primary/20 text-[11px] sm:text-xs text-primary font-medium animate-fade-in">
          <div className="flex items-center gap-1.5">
            <Maximize2 className="h-3 w-3 shrink-0" />
            <span>
              {needsFullscreenGesture
                ? "Touchez le document pour reprendre le plein écran"
                : "Astuce : appuyez sur « Lire en plein écran » pour une meilleure lecture"}
            </span>
          </div>
          <button
            type="button"
            onClick={toggleAutoFullscreen}
            className="underline underline-offset-2 hover:text-primary/80 transition-colors"
            aria-pressed={!autoFullscreenDisabled}
            title="Activer ou désactiver la reprise automatique du plein écran pour ce document"
          >
            {autoFullscreenDisabled
              ? "Réactiver la reprise auto du plein écran"
              : "Désactiver la reprise auto du plein écran"}
          </button>
        </div>
      )}

      {/* PDF Content */}
      <div
        ref={setScrollArea}
        className={cn(
          // Pas de justify-center : centrée par mx-auto quand elle est plus étroite, la page zoomée
          // reste entièrement accessible en défilant (sinon sa partie gauche serait hors d'atteinte).
          "overflow-auto flex items-start py-4 px-2 bg-muted/50",
          isFullscreen ? "h-[calc(100dvh-48px)]" : "max-h-[75vh] min-h-[50vh]",
        )}
        // Le glissement à un doigt reste natif (fluide) ; le pincement est géré par le lecteur.
        style={{ WebkitOverflowScrolling: "touch", touchAction: "pan-x pan-y" }}
        data-pdf-scroll-area=""
      >
        {loading && (
          <div className="absolute inset-0 z-10 bg-background/85" aria-hidden="true">
            <div className="h-full w-full animate-pulse bg-muted/60" />
          </div>
        )}
        {documentSource && (
        // Enveloppe déplacée pendant le glissement pour tourner les pages (sans effet sur le zoom).
        // En plein écran, m-auto centre aussi la page verticalement quand elle est moins haute que
        // l'écran (téléphone en portrait) ; plus grande (zoom), les marges auto valent 0 et la page
        // reste entièrement accessible en défilant (contrairement à justify/items-center).
        <div ref={swipeElRef} className={isFullscreen ? "m-auto" : "mx-auto"} style={{ willChange: "transform" }} data-pdf-swipe="">
        <Document
          key={resolvedUrl}
          file={documentSource}
          options={pdfOptions}
          onLoadSuccess={onDocumentLoadSuccess}
          onLoadError={onDocumentLoadError}
          loading={null}
          className="select-none mx-auto relative"
        >
          {layers.map((layer) => {
            const isFront = layer.id === front.id;
            const page = (
              <Page
                key={`page-${currentPage}`}
                pageNumber={currentPage}
                scale={layer.scale}
                renderTextLayer={false}
                renderAnnotationLayer={false}
                devicePixelRatio={dprForScale(layer.scale)}
                loading={null}
                className="shadow-lg mx-auto"
                onRenderSuccess={() => {
                  onLayerRendered(layer.id);
                  if (isFront) { releaseHeightLock(); finishSlideIn(); scheduleOfflineCopy(); }
                }}
                onLoadSuccess={(p) => {
                  if (!isFront) return;
                  // page.originalWidth / page.view[2] is the PDF's native point width.
                  const dims = p as unknown as { originalWidth?: number; originalHeight?: number };
                  const w = dims.originalWidth ?? p.view?.[2];
                  const h = dims.originalHeight ?? p.view?.[3];
                  if (w && h && (nativeSize?.w !== w || nativeSize?.h !== h)) setNativeSize({ w, h });
                  if (w && pageNativeWidthRef.current !== w) {
                    pageNativeWidthRef.current = w;
                    recomputeFitScale();
                  }
                }}
              />
            );
            return isFront ? (
              <div key={layer.id} ref={frontElRef} style={{ transformOrigin: "0 0" }} data-pdf-page-layer="front">
                {page}
              </div>
            ) : (
              // Calque de redessin : dessiné hors champ, sans agrandir la zone de défilement.
              <div
                key={layer.id}
                aria-hidden="true"
                style={{ position: "absolute", left: 0, top: 0, width: 0, height: 0, overflow: "hidden", visibility: "hidden" }}
              >
                {page}
              </div>
            );
          })}
        </Document>
        </div>
        )}
      </div>

      {/* Aperçu terminé : message par-dessus la zone de lecture (la barre d'outils reste accessible). */}
      {showEnd && endPanel && (
        <div className="absolute inset-x-0 bottom-0 top-12 z-30 flex items-center justify-center bg-background/95 backdrop-blur-sm p-4 overflow-auto">
          {endPanel}
        </div>
      )}

      {/* Notes : panneau dans le lecteur (reste visible en plein écran, contrairement à une fenêtre). */}
      {renderNotes && notesOpen && (
        <div
          className="absolute inset-y-0 right-0 z-40 w-full sm:w-[360px] max-w-full flex flex-col bg-card shadow-2xl sm:border-l border-border"
          style={{ WebkitUserSelect: "text", userSelect: "text" }}
          onTouchStart={(e) => e.stopPropagation()}
          role="dialog"
          aria-label="Notes et signets"
        >
          {renderNotes({ page: currentPage, close: () => setNotesOpen(false) })}
        </div>
      )}

      {/* Watermark */}
      <div
        className="absolute inset-0 pointer-events-none flex items-center justify-center opacity-[0.08]"
        style={{ zIndex: 10 }}
      >
        <div className="text-4xl font-bold text-foreground rotate-[-30deg] whitespace-nowrap">
          KMG LECTURE
        </div>
      </div>

      {/* Protection badge */}
      <div className="absolute bottom-2 right-2 bg-background/80 backdrop-blur-sm px-3 py-1.5 rounded-lg flex items-center gap-2 text-xs text-muted-foreground z-20">
        <Lock className="h-3 w-3" />
        Document protégé
      </div>
    </div>
  );
}
