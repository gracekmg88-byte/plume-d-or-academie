import { useEffect, useCallback, useState, useMemo, useRef, useLayoutEffect } from "react";
import { useParams, Link, useSearchParams, useLocation, useNavigate, Navigate } from "react-router-dom";
import { ArrowLeft, Book, FileText, GraduationCap, Newspaper, Eye, Calendar, User, Lock, Download, WifiOff, CheckCircle, Heart, Loader2, Crown } from "lucide-react";
import { Layout } from "@/components/layout/Layout";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { CachedImage } from "@/components/ui/cached-image";
import { ProtectedPdfViewer } from "@/components/publications/ProtectedPdfViewer";
import { AnnotationsPanel } from "@/components/publications/AnnotationsPanel";
import { useAnnotations } from "@/hooks/useAnnotations";
import { toast } from "sonner";
import { AISummary } from "@/components/publications/AISummary";
import { usePublication, useIncrementViews, useIncrementDownloads } from "@/hooks/usePublications";
import { useAuth } from "@/hooks/useAuth";
import { useSubscription } from "@/hooks/useSubscription";
import { useBillingConfig } from "@/hooks/useBillingConfig";
import { useDownloadSetting } from "@/hooks/useDownloadSetting";
import { useOnlineStatus } from "@/hooks/useOffline";
import { useLanguage } from "@/contexts/LanguageContext";
import { savePublicationOffline, getOfflinePublication, isPublicationCached, removeOfflinePublication, type OfflinePublication } from "@/lib/offline-storage";
import { createVisibleTimer } from "@/lib/visible-timer";
import { useTrackReading } from "@/hooks/useReadingHistory";
import { useReadingTracker } from "@/hooks/useReadingTracker";
import { supabase } from "@/integrations/supabase/client";
import { FavoriteButton } from "@/components/publications/FavoriteButton";
import { ReadingGate } from "@/components/auth/ReadingGate";
import { rememberReturn, takeOpenReader } from "@/lib/signup-invite";
import { ShareButtons } from "@/components/publications/ShareButtons";
import { cn } from "@/lib/utils";
import { CommentsList } from "@/components/publications/CommentsList";
import { CertificationSection } from "@/components/publications/CertificationSection";
import { format } from "date-fns";
import { fr, enUS } from "date-fns/locale";
import { SEO } from "@/components/seo/SEO";
import { publicationSeo, SITE_URL, type SeoPublication } from "@/seo/pageSeo";
import { CiteButton } from "@/components/publications/CiteButton";
import { CatalogNotice } from "@/components/publications/CatalogNotice";
import type { CatalogFields } from "@/lib/catalog";
import { useReadingUrl, ReadingAccessError, usePremiumEnforced, type ReadingPreview } from "@/hooks/usePremium";
import { Breadcrumb } from "@/components/publications/Breadcrumb";
import { SimilarBooks } from "@/components/publications/SimilarBooks";
import { buildPublicationPath, buildAuthorPath, parseSlugSuffix, categoryPath } from "@/lib/slug";
import { ensureNavigationReady, prefetchRoute } from "@/lib/route-preload";
import { preloadPdfEngine } from "@/lib/pdf-engine";

type Category = "livre" | "memoire" | "tfc" | "article";

const categoryConfig: Record<Category, { label: string; icon: typeof Book; className: string }> = {
  livre: { label: "Livre", icon: Book, className: "bg-primary/10 text-primary" },
  memoire: { label: "Mémoire", icon: GraduationCap, className: "bg-secondary/80 text-secondary-foreground" },
  tfc: { label: "TFC", icon: FileText, className: "bg-accent text-accent-foreground" },
  article: { label: "Article", icon: Newspaper, className: "bg-muted text-muted-foreground" },
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Les protections anti-copie visent le document, pas ce que le lecteur écrit lui-même
// (notes, commentaires) : dans un champ de saisie, sélection et copie restent permises.
function isOwnTextTarget(target: EventTarget | null): boolean {
  const el = target instanceof Element ? target : (target as Node | null)?.parentElement ?? null;
  return !!el?.closest('textarea, input, [contenteditable="true"], [data-allow-copy]');
}

export default function Publication() {
  const { id: rawId, slug } = useParams<{ id: string; slug: string }>();
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const pageFromUrl = parseInt(searchParams.get("page") || "0", 10);
  const isOnline = useOnlineStatus();
  const returnState = location.state as {
    returnTo?: string;
    returnKey?: string | null;
    returnPublicationId?: string | null;
  } | null;
  const initialPublicationId = returnState?.returnPublicationId && UUID_RE.test(returnState.returnPublicationId)
    ? returnState.returnPublicationId
    : undefined;

  // Three URL shapes are supported:
  // 1) /publication/:id where :id is a UUID
  // 2) /publication/:id where :id is a publication_number (e.g. KMG-LIV-2026-001)
  // 3) /livre/:slug, /memoire/:slug, /tfc/:slug, /article/:slug — slug ends with 6-hex UUID prefix
  const isUuid = !!rawId && UUID_RE.test(rawId);
  const slugSuffix = parseSlugSuffix(slug);

  const [resolvedUuid, setResolvedUuid] = useState<string | null | undefined>(
    isUuid ? rawId : initialPublicationId,
  );
  // Échec réseau (≠ livre inexistant) : on l'affiche honnêtement avec « Réessayer ».
  const [resolveFailed, setResolveFailed] = useState(false);
  const [resolveAttempt, setResolveAttempt] = useState(0);

  // Commence à télécharger le moteur du lecteur PDF dès l'arrivée sur la fiche du livre.
  useEffect(() => { preloadPdfEngine(); }, []);

  useEffect(() => {
    if (isUuid) {
      setResolvedUuid(rawId);
      return;
    }
    if (initialPublicationId) {
      setResolvedUuid(initialPublicationId);
      return;
    }
    // Reset to undefined so the skeleton stays visible while we resolve.
    setResolvedUuid(undefined);
    setResolveFailed(false);
    // Une recherche qui échoue (4G instable, appli réveillée, session à renouveler) n'est PAS un
    // livre introuvable : jusqu'à 3 essais espacés, puis message « problème de connexion ».
    const withRetry = async <T,>(run: () => PromiseLike<{ data: T | null; error: unknown }>, isCancelled: () => boolean) => {
      for (let attempt = 0; attempt < 3; attempt++) {
        const { data, error } = await run();
        if (!error) return { data, failed: false };
        if (isCancelled()) break;
        await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
      }
      return { data: null, failed: true };
    };
    // Slug → resolve UUID by id prefix
    if (slugSuffix) {
      let cancelled = false;
      (async () => {
        const lo = `${slugSuffix}00-0000-0000-0000-000000000000`;
        const hi = `${slugSuffix}ff-ffff-ffff-ffff-ffffffffffff`;
        const { data, failed } = await withRetry<{ id: string }>(() => supabase
          .from("publications")
          .select("id")
          .gte("id", lo)
          .lte("id", hi)
          .eq("is_published", true)
          .limit(1)
          .maybeSingle(), () => cancelled);
        if (cancelled) return;
        setResolveFailed(failed);
        setResolvedUuid(data?.id ?? null);
      })();
      return () => { cancelled = true; };
    }
    // publication_number → resolve UUID
    if (!rawId) return;
    let cancelled = false;
    (async () => {
      const code = rawId.toUpperCase();
      const { data } = await supabase
        .from("publications")
        .select("id")
        .eq("publication_number", code)
        .maybeSingle();
      let resolved = data?.id ?? null;
      // Repli pour les QR codes des certificats déjà délivrés : le numéro peut n'exister
      // que dans la table certificates (numéro de publication ou de certificat).
      if (!resolved && /^[A-Z0-9-]{3,40}$/.test(code)) {
        const { data: cert } = await supabase
          .from("certificates")
          .select("publication_id")
          .or(`publication_number.eq.${code},certificate_number.eq.${code}`)
          .limit(1)
          .maybeSingle();
        resolved = cert?.publication_id ?? null;
      }
      if (!cancelled) setResolvedUuid(resolved);
    })();
    return () => { cancelled = true; };
  }, [rawId, isUuid, slugSuffix, initialPublicationId, resolveAttempt]);

  const id = isUuid ? rawId : (resolvedUuid || "");
  const publicationQuery = usePublication(id);
  const { data: publication, isLoading, error, refetch: refetchPublication } = publicationQuery;
  // La fiche peut d'abord s'afficher depuis la liste gardée sur l'appareil (rapide), mais cette copie
  // peut être ANCIENNE (livre passé depuis en « réservé aux abonnés »). Le PDF n'est donc proposé
  // qu'une fois la fiche confirmée par le serveur — sinon un PDF mémorisé s'ouvrait quelques secondes.
  const publicationFresh = publicationQuery.isFetchedAfterMount && !publicationQuery.isFetching;
  const incrementViews = useIncrementViews();
  const incrementDownloads = useIncrementDownloads();
  const { user, authReady, isAdmin, adminChecking } = useAuth();
  const { isPremium, isLoading: subscriptionLoading } = useSubscription();
  const { data: premiumEnforced } = usePremiumEnforced();
  const { hidePremiumUI } = useBillingConfig();
  const { t, language } = useLanguage();
  const { allowDownloads } = useDownloadSetting();
  const [offlineData, setOfflineData] = useState<OfflinePublication | null>(null);
  const [offlineLoading, setOfflineLoading] = useState(!isOnline);
  const [isCached, setIsCached] = useState(false);
  const [resumePage, setResumePage] = useState<number>(pageFromUrl || 1);
  const [currentViewPage, setCurrentViewPage] = useState<number>(pageFromUrl || 1);
  // Notes et signets du lecteur : bouton signet et panneau « Notes » dans le lecteur.
  const { notes: myNotes, bookmarks: myBookmarks, toggleBookmark } = useAnnotations(id ?? "");
  const bookmarkedPages = useMemo(() => myBookmarks.map((b) => b.page_number), [myBookmarks]);
  const [jumpRequest, setJumpRequest] = useState<{ page: number; seq: number } | null>(null);
  const goToPage = useCallback((page: number) => setJumpRequest((r) => ({ page, seq: (r?.seq ?? 0) + 1 })), []);
  const handleToggleBookmark = useCallback(async (page: number) => {
    try {
      const marked = await toggleBookmark.mutateAsync(page);
      toast.success(marked ? t("notes.bookmarkAdded", { page: String(page) }) : t("notes.bookmarkRemoved"));
    } catch {
      toast.error(t("notes.error"));
    }
  }, [toggleBookmark, t]);
  // Page réellement affichée par le lecteur (0 = document pas encore chargé) : suivi des pages lues.
  const [displayedPage, setDisplayedPage] = useState(0);
  const { startReading, updateDuration, savePageProgress } = useTrackReading();
  const readingRecordId = useRef<string | null>(null);
  const currentPageRef = useRef<number>(resumePage);
  const saveTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const incrementedViewForIdRef = useRef<string | null>(null);
  // Adresse du PDF déjà ouverte dans le lecteur pour ce livre : gardée telle quelle pendant la
  // lecture (revérification de la fiche en arrière-plan, connexion qui saute un instant…). Sinon le
  // lecteur se fermait et rechargeait le document : page et zoom perdus, « chargement » sans fin.
  const shownPdfRef = useRef<{ id: string; url: string; at: number; renew?: boolean } | null>(null);
  // Hauteur du lecteur (et des annotations) pour ce livre, mémorisée pendant la session. Au retour sur
  // la fiche (ex. après un « livre similaire »), la place est réservée pendant la vérification : la page
  // garde sa hauteur et le retour ramène exactement à l'endroit quitté (avant : trop bas, vers le pied de page).
  const viewerObserverRef = useRef<ResizeObserver | null>(null);
  const viewerHeightKey = `kmg:viewer-h:${rawId}`;
  const savedViewerHeight = (() => {
    try { return Number(sessionStorage.getItem(viewerHeightKey)) || 0; } catch { return 0; }
  })();
  const measureViewer = useCallback((el: HTMLDivElement | null) => {
    viewerObserverRef.current?.disconnect();
    viewerObserverRef.current = null;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => {
      const h = Math.round(el.getBoundingClientRect().height);
      if (h > 200) { try { sessionStorage.setItem(viewerHeightKey, String(h)); } catch { /* sans gravité */ } }
    });
    ro.observe(el);
    viewerObserverRef.current = ro;
  }, [viewerHeightKey]);
  const routeKey = `${location.pathname}${location.search}`;
  const returnTo = typeof returnState?.returnTo === "string"
    ? returnState.returnTo
    : "/bibliotheque";
  const returnKey = returnState?.returnKey ?? null;
  const backTarget = useMemo(() => {
    if (!returnTo || returnTo.startsWith("/publication/")) {
      return "/bibliotheque";
    }

    return returnTo;
  }, [returnTo]);
  const backState = useMemo(
    () => ({
      restoredFromPublication: true,
      returnKey,
    }),
    [returnKey],
  );

  const handleBack = useCallback(
    async (e: React.MouseEvent) => {
      e.preventDefault();
      if (returnState?.returnTo && window.history.length > 1) {
        try {
          await ensureNavigationReady(returnState.returnTo);
        } catch {
          // ignore and continue navigation
        }
        navigate(-1);
        return;
      }

      try {
        await ensureNavigationReady(backTarget);
      } catch {
        // ignore and continue navigation
      }

      navigate(backTarget, { replace: true, state: backState });
    },
    [navigate, returnState, backTarget, backState],
  );

  // Pre-warm the back-target bundle as soon as Publication mounts so the
  // return navigation never triggers a Suspense flash (white page).
  useEffect(() => {
    prefetchRoute(backTarget);
    prefetchRoute("/bibliotheque");
    prefetchRoute("/");
  }, [backTarget]);


  // Fetch last read page from DB if not provided in URL
  useEffect(() => {
    if (!id || !user || pageFromUrl > 0) return;
    supabase
      .from("reading_history")
      .select("last_page_read")
      .eq("user_id", user.id)
      .eq("publication_id", id)
      .not("last_page_read", "is", null)
      .gt("last_page_read", 1)
      .order("started_at", { ascending: false })
      .limit(1)
      .then(({ data }) => {
        if (data && data.length > 0 && data[0].last_page_read) {
          const page = data[0].last_page_read;
          setResumePage(page);
          currentPageRef.current = page;
        }
      });
  }, [id, user, pageFromUrl]);

  useEffect(() => {
    setOfflineData(null);
    setOfflineLoading(!isOnline);
    setIsCached(false);
  }, [routeKey, isOnline]);

  const hasFullAccess = hidePremiumUI || isPremium;
  // Adresse du PDF : publique (livre gratuit) ou lien temporaire délivré par le serveur après
  // vérification de l'abonnement (livre Premium).
  const readingUrlQuery = useReadingUrl(publication as { id: string; access_level?: string | null; file_url: string | null } | undefined, isOnline && publicationFresh && !!user);
  // Lecture réservée aux personnes connectées. Exceptions : hors ligne (document déjà gardé sur
  // l'appareil) et lecture déjà en cours (session qui saute un instant : on ne ferme pas le lecteur).
  const readingStarted = shownPdfRef.current?.id === id;
  const needsLogin = isOnline && authReady && !user && !readingStarted;
  const authPending = isOnline && !authReady && !readingStarted;
  const readingUrl = needsLogin || authPending ? null : readingUrlQuery.data ?? null;
  const serverDenied = readingUrlQuery.error instanceof ReadingAccessError ? readingUrlQuery.error : null;
  // Refus affiché IMMÉDIATEMENT quand l'appareil sait déjà que la personne n'y a pas droit (pas
  // connectée, ou connectée sans abonnement) : plus d'attente de la réponse du serveur (1 à 3 s).
  // Le serveur reste seul juge : s'il délivre finalement le lien, le PDF s'affiche à la place.
  const predictedDenied = (() => {
    if ((publication as { access_level?: string | null } | undefined)?.access_level !== "premium") return null;
    if (premiumEnforced === false || !authReady || readingUrlQuery.data || !readingUrlQuery.isFetching) return null;
    if (!user || subscriptionLoading || adminChecking || isAdmin || isPremium) return null;
    return { code: "premium_required" as const, message: "Ce document est réservé aux abonnés Premium." };
  })();
  // Ouvrage réservé aux abonnés, lecteur non abonné : l'aperçu gratuit (premières pages, adresse
  // publique) s'ouvre DÈS LE CLIC, sans attendre la réponse du serveur ni afficher le cadenas.
  // Le PDF complet n'est jamais concerné : il reste délivré par le serveur aux seuls abonnés.
  const instantPreview: ReadingPreview | null = (() => {
    const p = publication as {
      access_level?: string | null; preview_url?: string | null; preview_pages?: number | null;
      preview_total_pages?: number | null; page_count?: number | null;
    } | undefined;
    if (!isOnline || p?.access_level !== "premium" || !p.preview_url?.startsWith("https://")) return null;
    if (premiumEnforced === false || !authReady || !user || readingUrl) return null;
    if (subscriptionLoading || adminChecking || isAdmin || isPremium) return null;
    return { url: p.preview_url, pages: p.preview_pages || 10, totalPages: p.preview_total_pages ?? p.page_count ?? null };
  })();
  const readingDenied: { code: string; message: string } | null = needsLogin ? null : serverDenied ?? predictedDenied ?? (instantPreview
    ? { code: "premium_required", message: "Ce document est réservé aux abonnés Premium." }
    : null);
  // Aperçu gratuit des premières pages (adresse connue dès le clic, sinon délivrée par le serveur).
  const preview = instantPreview ?? serverDenied?.preview ?? null;
  // « Connectez-vous… » affiché : le lecteur va sans doute toucher « Se connecter » → bouton Google préchargé.
  useEffect(() => {
    if (readingDenied?.code === "login_required") void import("@/lib/google-gsi").then((m) => m.preloadGoogleSignIn());
    // Accès refusé par le serveur : on retire aussi la copie hors ligne éventuelle de ce livre.
    if (serverDenied && id) void removeOfflinePublication(id).then(() => setIsCached(false)).catch(() => undefined);
  }, [readingDenied?.code, !!serverDenied, id]);
  // Connexion faite pour lire ce document : on montre tout de suite le lecteur.
  const readerReady = !!user && (!!readingUrl || !!preview);
  useEffect(() => {
    if (!readerReady || !takeOpenReader()) return;
    const go = () => document.getElementById("document-viewer")?.scrollIntoView({ block: "start", behavior: "instant" as ScrollBehavior });
    // Deux fois : la page reprend d'abord sa position, puis le lecteur prend sa taille.
    const timers = [100, 1700].map((ms) => window.setTimeout(go, ms));
    const stop = () => timers.forEach((id) => window.clearTimeout(id));
    window.addEventListener("touchstart", stop, { passive: true, once: true });
    window.addEventListener("wheel", stop, { passive: true, once: true });
    return () => {
      stop();
      window.removeEventListener("touchstart", stop);
      window.removeEventListener("wheel", stop);
    };
  }, [readerReady]);
  const dateLocale = language === "fr" ? fr : enUS;

  // Load offline data if not online
  useEffect(() => {
    if (!id) return;
    // Check if cached
    isPublicationCached(id).then(setIsCached);
    if (!isOnline) {
      getOfflinePublication(id).then((data) => {
        setOfflineData(data);
        setOfflineLoading(false);
      });
    }
  }, [id, isOnline]);

  // Auto-save publication for offline when viewed online
  useEffect(() => {
    if (publication && isOnline && readingUrl) {
      savePublicationOffline({ ...publication, file_url: readingUrl }).then(() => setIsCached(true));
    }
  }, [publication, isOnline, readingUrl]);

  // Prevent copy, right-click and keyboard shortcuts
  const preventCopy = useCallback((e: Event) => {
    if (e.type !== 'contextmenu' && isOwnTextTarget(e.target)) return;
    e.preventDefault();
    return false;
  }, []);

  const preventKeyboardShortcuts = useCallback((e: KeyboardEvent) => {
    if (isOwnTextTarget(e.target) && e.key !== 'PrintScreen' && e.key !== 'p' && e.key !== 's') return;
    if (
      (e.ctrlKey && (e.key === 'c' || e.key === 'p' || e.key === 's' || e.key === 'a')) ||
      (e.metaKey && (e.key === 'c' || e.key === 'p' || e.key === 's' || e.key === 'a')) ||
      e.key === 'PrintScreen'
    ) {
      e.preventDefault();
      return false;
    }
  }, []);

  const preventTouchMenu = useCallback((e: TouchEvent) => {
    if (e.touches.length > 1) e.preventDefault();
  }, []);

  const preventDrag = useCallback((e: DragEvent) => {
    e.preventDefault();
    return false;
  }, []);

  // Track reading time
  useEffect(() => {
    if (!id || !user || !isOnline) return;
    // Temps passé page visible seulement, enregistré toutes les 30 s et dès que la page est cachée :
    // à la fermeture d'un onglet, le navigateur n'attend pas un dernier envoi.
    let recordId: string | null = null;
    let closed = false;
    let savedSeconds = 0;
    const timer = createVisibleTimer(document.visibilityState === "visible");
    const save = () => {
      const seconds = timer.seconds();
      if (!recordId || seconds <= 2 || seconds === savedSeconds) return;
      savedSeconds = seconds;
      updateDuration.mutate({ recordId, seconds, lastPage: currentPageRef.current });
    };
    startReading.mutateAsync(id).then((newId) => {
      if (!newId) return;
      recordId = newId;
      if (closed) save();
      else readingRecordId.current = newId;
    }).catch(() => undefined);

    const onVisibility = () => {
      const visible = document.visibilityState === "visible";
      timer.setVisible(visible);
      if (!visible) save();
    };
    document.addEventListener("visibilitychange", onVisibility);
    const interval = window.setInterval(() => { if (document.visibilityState === "visible") save(); }, 30_000);

    return () => {
      closed = true;
      document.removeEventListener("visibilitychange", onVisibility);
      window.clearInterval(interval);
      if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);
      timer.setVisible(false);
      save();
      readingRecordId.current = null;
    };
  }, [id, user, isOnline]);

  // Livre Premium : le lien de lecture délivré par le serveur expire après 60 min. Si le lecteur
  // n'arrive plus à lire le document après 40 min (ou plus) de lecture, on redemande un lien.
  const refetchReadingUrl = readingUrlQuery.refetch;
  const handleSourceError = useCallback(() => {
    const s = shownPdfRef.current;
    if (!s || s.id !== id || !navigator.onLine) return;
    if ((publication as { access_level?: string | null } | undefined)?.access_level !== "premium") return;
    if (Date.now() - s.at < 40 * 60_000 || s.renew) return;
    s.renew = true;
    void refetchReadingUrl();
  }, [id, publication, refetchReadingUrl]);

  // Save page progress on every page change (debounced)
  const handlePageChange = useCallback((page: number) => {
    currentPageRef.current = page;
    setCurrentViewPage(page);
    if (saveTimeoutRef.current) clearTimeout(saveTimeoutRef.current);
    saveTimeoutRef.current = setTimeout(() => {
      if (readingRecordId.current && page > 0) {
        savePageProgress.mutate({ recordId: readingRecordId.current, lastPage: page });
      }
    }, 1500);
  }, [savePageProgress]);

  useLayoutEffect(() => {
    if (id && incrementedViewForIdRef.current !== id) {
      incrementedViewForIdRef.current = id;
      incrementViews.mutate(id);
    }

    document.addEventListener('copy', preventCopy);
    document.addEventListener('cut', preventCopy);
    document.addEventListener('contextmenu', preventCopy);
    document.addEventListener('keydown', preventKeyboardShortcuts);
    document.addEventListener('touchstart', preventTouchMenu, { passive: false });
    document.addEventListener('dragstart', preventDrag);
    document.addEventListener('selectstart', preventCopy);
    document.body.style.webkitUserSelect = 'none';
    document.body.style.userSelect = 'none';

    return () => {
      document.removeEventListener('copy', preventCopy);
      document.removeEventListener('cut', preventCopy);
      document.removeEventListener('contextmenu', preventCopy);
      document.removeEventListener('keydown', preventKeyboardShortcuts);
      document.removeEventListener('touchstart', preventTouchMenu);
      document.removeEventListener('dragstart', preventDrag);
      document.removeEventListener('selectstart', preventCopy);
      document.body.style.webkitUserSelect = '';
      document.body.style.userSelect = '';
    };
  }, [id, incrementViews, preventCopy, preventKeyboardShortcuts, preventTouchMenu, preventDrag]);

  // Use offline data when not online
  const displayPub = isOnline ? publication : (offlineData || publication);

  // Programme auteurs : signale au serveur les pages réellement lues (le serveur décide si elles
  // comptent). Ne fait rien pour un ouvrage hors programme ou un lecteur non concerné.
  useReadingTracker(publication?.royalty_eligible ? publication.id : undefined, displayedPage, "document-viewer", displayedPage > 0);
  // While we're still resolving a slug/publication_number to a UUID, keep the
  // loading skeleton visible to avoid a "not found" flash before the fetch runs.
  const resolvingId = !isUuid && resolvedUuid === undefined;
  // Connexion perdue pendant la lecture : la page reste affichée (avant, elle était remplacée par un
  // écran de chargement, ce qui fermait le lecteur).
  const actualLoading = resolvingId || (isOnline ? (isLoading || subscriptionLoading || !id) : offlineLoading && !publication);

  if (actualLoading) {
    return (
      <Layout>
        <div className="container py-12">
          <div className="animate-pulse space-y-8">
            <div className="h-8 bg-muted rounded w-32" />
            <div className="grid lg:grid-cols-3 gap-8">
              <div className="aspect-[3/4] bg-muted rounded-lg" />
              <div className="lg:col-span-2 space-y-4">
                <div className="h-10 bg-muted rounded w-3/4" />
                <div className="h-6 bg-muted rounded w-1/4" />
                <div className="h-24 bg-muted rounded" />
              </div>
            </div>
          </div>
        </div>
      </Layout>
    );
  }

  // Erreur réseau (et non « livre inexistant ») : PGRST116 = aucune ligne → vrai « introuvable ».
  const loadFailed = isOnline && (resolveFailed || (!!error && (error as { code?: string }).code !== "PGRST116"));
  if (!displayPub && loadFailed) {
    return (
      <Layout>
        <div className="container py-12 text-center">
          <WifiOff className="h-8 w-8 mx-auto text-amber-600 mb-4" />
          <h1 className="font-serif text-2xl font-bold text-foreground mb-4">Problème de connexion</h1>
          <p className="text-muted-foreground mb-6">Le document n'a pas pu être chargé. Vérifiez votre connexion internet, puis réessayez.</p>
          <div className="flex flex-wrap justify-center gap-2">
            <Button onClick={() => { setResolveAttempt((n) => n + 1); void refetchPublication(); }}>Réessayer</Button>
            <Button asChild variant="outline"><Link to="/bibliotheque">{t("pub.back")}</Link></Button>
          </div>
        </div>
      </Layout>
    );
  }

  if (!displayPub) {
    return (
      <Layout>
        <div className="container py-12 text-center">
          {!isOnline && (
            <div className="flex items-center justify-center gap-2 text-amber-600 mb-4">
              <WifiOff className="h-5 w-5" />
              <span className="text-sm font-medium">{t("pub.offlineMode")}</span>
            </div>
          )}
          <h1 className="font-serif text-2xl font-bold text-foreground mb-4">{t("pub.notFound")}</h1>
          <p className="text-muted-foreground mb-6">
            {!isOnline ? t("pub.notFoundOffline") : t("pub.notFoundOnline")}
          </p>
          <Button variant="outline" className="gap-2" asChild>
            <Link to={backTarget} replace state={backState} preventScrollReset onClick={handleBack}>
              <ArrowLeft className="h-4 w-4" />
              {t("pub.back")}
            </Link>
          </Button>
        </div>
      </Layout>
    );
  }

  const config = categoryConfig[displayPub.category as Category];
  const Icon = config.icon;

  // For offline, use local PDF URI if available
  const computedPdfUrl = !isOnline && offlineData?.local_pdf_uri
    ? offlineData.local_pdf_uri
    : !publicationFresh || needsLogin || authPending
      ? null
      : readingUrl ?? ((displayPub as { access_level?: string | null }).access_level !== "premium" ? displayPub.file_url : null);
  const shown = shownPdfRef.current?.id === id && !readingDenied ? shownPdfRef.current : null;
  // Lien renouvelé demandé (lien Premium expiré) : on adopte le nouveau dès qu'il arrive.
  const keptPdf = shown && !(shown.renew && computedPdfUrl && computedPdfUrl !== shown.url) ? shown.url : null;
  const pdfUrl = keptPdf ?? computedPdfUrl;
  if (readingDenied) shownPdfRef.current = null;
  else if (pdfUrl && id && pdfUrl !== shown?.url) shownPdfRef.current = { id, url: pdfUrl, at: Date.now() };

  const pubCategory = displayPub.category as Category | undefined;
  const pubType: "book" | "article" =
    pubCategory === "livre" ? "book" : "article";
  // Balises de référencement : même module que les pages prérendues et les Pages Functions
  // (src/seo/pageSeo.ts) — titre « Titre | Auteur | KMG Bibliothèque », JSON-LD, Open Graph.
  const seoPage = publicationSeo(displayPub as SeoPublication);
  const canonicalPath = seoPage.path;
  const notesWork = {
    title: displayPub.title,
    author: displayPub.author,
    year: (displayPub as { publication_year?: number | null }).publication_year ?? null,
    url: `${SITE_URL}${canonicalPath}`,
  };
  const coverAlt = seoPage.imageAlt;
  const authorPath = displayPub.author ? buildAuthorPath(displayPub.author) : null;

  const categoryLabel = config.label;
  const categoryRoute = categoryPath(displayPub.category);

  const seoKeywords = [
    displayPub.title,
    displayPub.author || "",
    categoryLabel,
    "KMG Bibliothèque",
    pubCategory === "livre" ? "livre numérique" : "",
    pubCategory === "memoire" ? "mémoire académique" : "",
    pubCategory === "tfc" ? "travail de fin de cycle" : "",
    pubCategory === "article" ? "article scientifique" : "",
  ].filter(Boolean);

  return (
    <Layout>
      <SEO
        title={seoPage.title}
        description={seoPage.description}
        path={canonicalPath}
        type={pubType}
        image={seoPage.image}
        keywords={seoKeywords}
        extraMeta={seoPage.extraMeta}
        jsonLd={seoPage.jsonLd}
      />

      <div className="container py-8 md:py-12">
        {/* Offline banner */}
        {!isOnline && (
          <div className="flex items-center gap-2 bg-amber-500/10 border border-amber-500/30 text-amber-700 dark:text-amber-400 rounded-lg px-4 py-2 mb-6 text-sm">
            <WifiOff className="h-4 w-4 shrink-0" />
            <span>{t("pub.offlineBanner")}</span>
          </div>
        )}

        <Breadcrumb
          items={[
            { label: "Bibliothèque", to: "/bibliotheque" },
            { label: categoryLabel, to: `/bibliotheque?categorie=${categoryRoute}` },
            { label: displayPub.title },
          ]}
        />

        <Link
          to={backTarget}
          replace
          state={backState}
          preventScrollReset
          onClick={handleBack}
          className="inline-flex items-center gap-2 text-muted-foreground hover:text-foreground transition-colors mb-8"
        >
          <ArrowLeft className="h-4 w-4" />
          {t("pub.back")}
        </Link>

        <div className="grid lg:grid-cols-3 gap-8 lg:gap-12">
          {/* Cover Image */}
          <div className="hidden lg:block lg:col-span-1">
            <div className="sticky top-24">
              <div className="aspect-[3/4] rounded-xl overflow-hidden bg-muted shadow-elegant">
                {displayPub.cover_image_url ? (
                  <CachedImage
                    src={displayPub.cover_image_url}
                    alt={coverAlt}
                    className="h-full w-full object-cover"
                    containerClassName="h-full w-full"
                    fallbackIcon={<Icon className="h-24 w-24 text-muted-foreground/30" />}
                    loading="eager"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-muted to-accent">
                    <Icon className="h-24 w-24 text-muted-foreground/30" />
                  </div>
                )}
              </div>

              {/* Download Button */}
              <div className="mt-6 space-y-3">
                {readingUrl && hasFullAccess && isOnline && allowDownloads && (displayPub as any).allow_download !== false && (
                  <a
                    href={readingUrl}
                    download
                    onClick={() => {
                      incrementDownloads.mutate(displayPub.id);
                    }}
                  >
                    <Button className="w-full gap-2">
                      <Download className="h-4 w-4" />
                      {t("pub.download")}
                    </Button>
                  </a>
                )}
                {isCached && (
                  <div className="flex items-center gap-1.5 text-xs text-emerald-600 dark:text-emerald-400 justify-center">
                    <CheckCircle className="h-3.5 w-3.5" />
                    <span>{t("pub.availableOffline")}</span>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Content */}
          <div className="lg:col-span-2 space-y-6 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <Badge className={cn("text-sm", config.className)}>
                <Icon className="h-4 w-4 mr-1" />
                {config.label}
              </Badge>
              <FavoriteButton publicationId={id!} size="sm" />
              <ShareButtons
                title={displayPub.title}
                description={displayPub.description || undefined}
                publicationId={id!}
              />
              <CiteButton
                title={displayPub.title}
                author={displayPub.author}
                category={displayPub.category}
                createdAt={displayPub.created_at}
                url={`${SITE_URL}${canonicalPath}`}
                publicationNumber={(displayPub as { publication_number?: string | null }).publication_number ?? null}
                catalog={displayPub as CatalogFields}
                abstract={(displayPub as { summary?: string | null }).summary || displayPub.description}
              />
            </div>

            <div className="lg:hidden">
              <div className="mx-auto w-full max-w-[17.5rem] sm:max-w-[19rem] md:max-w-sm">
                <div className="aspect-[3/4] rounded-xl overflow-hidden bg-muted shadow-elegant">
                  {displayPub.cover_image_url ? (
                    <CachedImage
                      src={displayPub.cover_image_url}
                      alt={coverAlt}
                      className="h-full w-full object-cover"
                      containerClassName="h-full w-full"
                      fallbackIcon={<Icon className="h-20 w-20 text-muted-foreground/30" />}
                      loading="eager"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-muted to-accent">
                      <Icon className="h-20 w-20 text-muted-foreground/30" />
                    </div>
                  )}
                </div>

                <div className="mt-4 space-y-3">
                  {readingUrl && hasFullAccess && isOnline && allowDownloads && (displayPub as any).allow_download !== false && (
                    <a
                      href={readingUrl}
                      download
                      onClick={() => {
                        incrementDownloads.mutate(displayPub.id);
                      }}
                    >
                      <Button className="w-full gap-2">
                        <Download className="h-4 w-4" />
                        {t("pub.download")}
                      </Button>
                    </a>
                  )}
                  {isCached && (
                    <div className="flex items-center gap-1.5 text-xs text-emerald-600 dark:text-emerald-400 justify-center">
                      <CheckCircle className="h-3.5 w-3.5" />
                      <span>{t("pub.availableOffline")}</span>
                    </div>
                  )}
                </div>
              </div>
            </div>

            <h1 className="font-serif text-3xl md:text-4xl lg:text-5xl font-bold text-foreground leading-tight">
              {displayPub.title}
            </h1>

            <div className="flex flex-wrap gap-4 text-muted-foreground">
              <div className="flex items-center gap-2">
                <User className="h-4 w-4" />
                {authorPath ? (
                  <Link to={authorPath} className="hover:text-foreground hover:underline transition-colors">
                    {displayPub.author}
                  </Link>
                ) : (
                  <span>{displayPub.author}</span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <Calendar className="h-4 w-4" />
                <span>{format(new Date(displayPub.created_at), "d MMMM yyyy", { locale: dateLocale })}</span>
              </div>
              <div className="flex items-center gap-2">
                <Eye className="h-4 w-4" />
                <span>{displayPub.views_count} {t("pub.views")}</span>
              </div>
            </div>

            {displayPub.description && (
              <div className="prose prose-lg max-w-none">
                <h2 className="font-serif text-xl font-semibold text-foreground mb-4">{t("pub.description")}</h2>
                <p className="text-muted-foreground leading-relaxed whitespace-pre-wrap">
                  {displayPub.description}
                </p>
              </div>
            )}

            {/* Notice bibliographique (catalogage) */}
            <CatalogNotice
              {...(displayPub as CatalogFields)}
              author={displayPub.author}
              category={displayPub.category}
              categoryLabel={categoryLabel}
              created_at={(displayPub as { created_at?: string | null }).created_at}
              description={displayPub.description}
              publication_number={(displayPub as { publication_number?: string | null }).publication_number ?? null}
              page_count={(displayPub as { page_count?: number | null }).page_count ?? null}
            />

            {/* Certification numérique */}
            <CertificationSection
              publicationId={id!}
              certificationStatus={(displayPub as any).certification_status}
              publicationTitle={displayPub.title}
              publicationAuthor={displayPub.author}
              publicationCategory={displayPub.category}
              publicationDate={(displayPub as any).created_at}
            />

            {/* AI Summary */}
            <AISummary
              publicationId={id!}
              title={displayPub.title}
              author={displayPub.author}
              category={displayPub.category}
              description={displayPub.description || undefined}
              existingSummary={(displayPub as any).summary || null}
              isAdmin={false}
            />

            {/* Visiteur non connecté : invitation à se connecter à la place du lecteur */}
            {!pdfUrl && needsLogin && (
              <ReadingGate
                key={id}
                previewPages={(displayPub as { access_level?: string | null }).access_level === "premium" && premiumEnforced !== false
                  ? (displayPub as { preview_pages?: number | null }).preview_pages || 10
                  : null}
              />
            )}

            {/* Vérification en cours (fiche confirmée par le serveur, droit de lecture) */}
            {!pdfUrl && !needsLogin && !readingDenied && isOnline && (authPending || !publicationFresh || readingUrlQuery.isFetching) && (
              <div
                className="mt-8 rounded-xl border border-border bg-card p-6 flex items-center justify-center gap-2 text-sm text-muted-foreground"
                id="document-viewer"
                style={savedViewerHeight ? { minHeight: savedViewerHeight } : undefined}
              >
                <Loader2 className="h-4 w-4 animate-spin" /> Préparation du document…
              </div>
            )}

            {/* Aperçu gratuit : les premières pages d'un ouvrage réservé aux abonnés */}
            {!pdfUrl && readingDenied && preview && (
              <div className="mt-8 scroll-mt-24" id="document-viewer">
                <h2 className="font-serif text-xl font-semibold text-foreground mb-2">{t("pub.document")}</h2>
                <div className="mb-3 rounded-lg border border-amber-500/40 bg-amber-500/5 px-3 py-2 text-sm flex items-start gap-2">
                  <Crown className="h-4 w-4 text-amber-600 mt-0.5 shrink-0" />
                  <span>
                    <span className="font-medium">Aperçu gratuit :</span> lisez les {preview.pages} premières pages
                    {preview.totalPages ? <> sur {preview.totalPages}</> : null}. La suite est réservée aux abonnés.
                  </span>
                </div>
                <ProtectedPdfViewer
                  fileUrl={preview.url}
                  title={displayPub.title}
                  initialPage={1}
                  fullPageCount={preview.totalPages}
                  onSourceError={() => { void readingUrlQuery.refetch(); }}
                  endPanel={<PreviewPaywall />}
                />
                <div className="mt-4"><PreviewPaywall compact /></div>
              </div>
            )}

            {/* Lecture refusée par le serveur (livre réservé aux abonnés) */}
            {!pdfUrl && readingDenied && !preview && (
              <div className="mt-8 rounded-xl border border-amber-500/40 bg-amber-500/5 p-6 text-center" id="document-viewer">
                <Lock className="h-8 w-8 mx-auto text-amber-600 mb-3" />
                <p className="font-semibold text-foreground mb-1">{readingDenied.message}</p>
                <div className="mt-4 flex flex-wrap justify-center gap-2">
                  {readingDenied.code === "login_required" ? (
                    <Button asChild><Link to="/auth" onClick={() => rememberReturn()}>Se connecter</Link></Button>
                  ) : (
                    <Button asChild><Link to="/abonnement/payer">Voir les formules Premium</Link></Button>
                  )}
                </div>
              </div>
            )}

            {/* PDF Viewer + Annotations */}
            {pdfUrl && (
              <div className="mt-8 scroll-mt-24" id="document-viewer" ref={measureViewer}>
                <h2 className="font-serif text-xl font-semibold text-foreground mb-4">{t("pub.document")}</h2>
                <div className="grid grid-cols-1 xl:grid-cols-[1fr_320px] gap-4">
                  {/* min-w-0 : une page zoomée défile dans le lecteur au lieu d'élargir la colonne. */}
                  <div className="min-w-0">
                    <ProtectedPdfViewer
                      fileUrl={pdfUrl}
                      title={displayPub.title}
                      initialPage={resumePage}
                      onPageChange={handlePageChange}
                      onSourceError={handleSourceError}
                      onDisplayedPage={setDisplayedPage}
                      renderNotes={({ page, close }) => (
                        <AnnotationsPanel
                          publicationId={id!}
                          currentPage={page}
                          onGoToPage={goToPage}
                          work={notesWork}
                          onClose={close}
                          className="h-full rounded-none border-0"
                        />
                      )}
                      notesCount={myNotes.length}
                      hideNotesButtonOnWide
                      bookmarkedPages={bookmarkedPages}
                      onToggleBookmark={user ? handleToggleBookmark : undefined}
                      jumpRequest={jumpRequest}
                    />
                    <p className="text-xs text-muted-foreground mt-2 flex items-center gap-1">
                      <Lock className="h-3 w-3" />
                      {t("pub.protected")}
                    </p>
                  </div>
                  {/* Grand écran : panneau à côté du lecteur. Téléphone et tablette : bouton « Notes » du lecteur. */}
                  <div className="hidden xl:block">
                    <AnnotationsPanel
                      publicationId={id!}
                      currentPage={currentViewPage}
                      onGoToPage={goToPage}
                      work={notesWork}
                      className="xl:sticky xl:top-20 xl:max-h-[75vh]"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Comments Section */}
            <div className="mt-10 border-t border-border pt-8">
              <CommentsList publicationId={id!} />
            </div>

            {/* Maillage interne SEO : auteur, catégorie, bibliothèque */}
            <nav
              aria-label="Explorer davantage"
              className="mt-10 border-t border-border pt-6 flex flex-wrap gap-2 text-sm"
            >
              {authorPath && (
                <Link
                  to={authorPath}
                  className="px-3 py-1.5 rounded-full bg-primary/10 text-primary hover:bg-primary/20 transition-colors"
                  rel="author"
                >
                  Toutes les publications de {displayPub.author}
                </Link>
              )}
              <Link
                to={`/bibliotheque?categorie=${displayPub.category}`}
                className="px-3 py-1.5 rounded-full bg-muted text-foreground hover:bg-muted/70 transition-colors"
              >
                Plus de {categoryLabel.toLowerCase()}
              </Link>
              <Link
                to="/bibliotheque"
                className="px-3 py-1.5 rounded-full bg-muted text-foreground hover:bg-muted/70 transition-colors"
              >
                Explorer toute la bibliothèque
              </Link>
            </nav>

            {/* Livres similaires — maillage interne SEO */}
            <SimilarBooks
              id={displayPub.id}
              category={displayPub.category}
              author={displayPub.author}
            />
          </div>
        </div>
      </div>
    </Layout>
  );
}

/** Fin de l'aperçu gratuit : invitation à s'abonner pour lire la suite. */
function PreviewPaywall({ compact }: { compact?: boolean }) {
  return (
    <div className={compact
      ? "rounded-xl border border-amber-500/40 bg-amber-500/5 p-4 flex flex-col sm:flex-row sm:items-center gap-3 justify-between"
      : "max-w-md text-center space-y-4"}>
      {!compact && <Crown className="h-10 w-10 text-amber-500 mx-auto" />}
      <div className={compact ? "text-sm" : "space-y-2"}>
        <p className={compact ? "font-medium" : "font-serif text-xl font-semibold text-foreground"}>
          Vous appréciez cet ouvrage ?
        </p>
        <p className="text-sm text-muted-foreground">
          Découvrez son contenu intégral en souscrivant à un abonnement. Profitez d'un accès complet à cet ouvrage
          ainsi qu'aux autres ressources réservées à nos abonnés.
        </p>
      </div>
      <Button asChild className="gap-2 shrink-0">
        <Link to="/abonnement/payer"><Crown className="h-4 w-4" />S'abonner pour continuer la lecture</Link>
      </Button>
    </div>
  );
}
