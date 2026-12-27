import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { SignupInviteHost } from "@/components/auth/SignupInvite";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, useLocation, useNavigationType } from "react-router-dom";

import { lazy, Suspense, useEffect, useLayoutEffect, useRef } from "react";
import { warmUpCache } from "@/lib/image-cache";
import { PushNotificationInit } from "@/components/PushNotificationInit";
import { WelcomeDialogs } from "@/components/layout/WelcomeDialogs";
import { ThemeProvider } from "@/contexts/ThemeContext";
import { LanguageProvider } from "@/contexts/LanguageContext";
import { AuthProvider, useAuth } from "@/hooks/useAuth";
import { recommendationsQuery } from "@/hooks/useRecommendations";
import { getSavedScrollPosition, saveScrollPosition } from "@/lib/scroll-restoration";
import { recordVisit } from "@/lib/nav-history";
import { recordSiteVisit } from "@/lib/site-visits";
import { rememberReturn } from "@/lib/signup-invite";
import {
  ensureNavigationReady,
  loadAProposPage,
  loadAbonnementPage,
  loadAdminDashboardPage,
  loadAdminDevicesPage,
  loadAdminVisitorsPage,
  loadAdminLoginPage,
  loadAdminMessagesPage,
  loadAdminSettingsPage,
  loadAdminSubmissionsPage,
  loadAdminUsersPage,
  loadAuthPage,
  loadBibliothequePage,
  loadChatPage,
  loadContactPage,
  loadDepotMemoirePage,
  loadEspaceAuteurPage,
  loadGuideAuteurPage,
  loadGuideArticlePage,
  loadGuidePartenariatPage,
  loadCataloguePage,
  loadAdminAuthorProgramPage,
  
  loadNotFoundPage,
  loadProfilPage,
  loadPublicationFormPage,
  loadPublicationPage,
  loadResetPasswordPage,
  preloadCommonRoutes,
  preloadMenuContent,
} from "@/lib/route-preload";

// Eager-load the home page for instant first paint
import Index from "./pages/Index";

// Lazy-load all other pages for code-splitting
const Bibliotheque = lazy(loadBibliothequePage);
const Publication = lazy(loadPublicationPage);
const APropos = lazy(loadAProposPage);
const Contact = lazy(loadContactPage);
const Auth = lazy(loadAuthPage);
const ResetPassword = lazy(loadResetPasswordPage);
const Profil = lazy(loadProfilPage);
const Abonnement = lazy(loadAbonnementPage);
const AbonnementPaiement = lazy(() => import("./pages/AbonnementPaiement"));
const MesNotes = lazy(() => import("./pages/MesNotes"));
const AbonnementRetour = lazy(() => import("./pages/AbonnementRetour"));
const AdminLogin = lazy(loadAdminLoginPage);
const AdminDashboard = lazy(loadAdminDashboardPage);
const AdminMessages = lazy(loadAdminMessagesPage);
const AdminSettings = lazy(loadAdminSettingsPage);
const AdminUsers = lazy(loadAdminUsersPage);
const PublicationForm = lazy(loadPublicationFormPage);
const AdminDevices = lazy(loadAdminDevicesPage);
const AdminSubmissions = lazy(loadAdminSubmissionsPage);
const DepotMemoire = lazy(loadDepotMemoirePage);
const EspaceAuteur = lazy(loadEspaceAuteurPage);
const GuideAuteur = lazy(loadGuideAuteurPage);
const GuideArticle = lazy(loadGuideArticlePage);
const GuidePartenariat = lazy(loadGuidePartenariatPage);
const Catalogue = lazy(loadCataloguePage);
const AdminAuthorProgram = lazy(loadAdminAuthorProgramPage);
const Chat = lazy(loadChatPage);

const NotFound = lazy(loadNotFoundPage);
const VerifyCertificate = lazy(() => import("./pages/VerifyCertificate"));
const VerifyHome = lazy(() => import("./pages/VerifyHome"));
const AdminCertificates = lazy(() => import("./pages/admin/AdminCertificates"));
const AdminAuthors = lazy(() => import("./pages/admin/AdminAuthors"));
const AdminPremium = lazy(() => import("./pages/admin/AdminPremium"));
const AdminSeo = lazy(() => import("./pages/admin/AdminSeo"));
const AdminDownloads = lazy(() => import("./pages/admin/AdminDownloads"));
const AdminModeration = lazy(() => import("./pages/admin/AdminModeration"));
const Telecharger = lazy(() => import("./pages/Telecharger"));
const Auteur = lazy(() => import("./pages/Auteur"));
const AdminAuthLogs = lazy(() => import("./pages/admin/AdminAuthLogs"));
const AdminVisitors = lazy(loadAdminVisitorsPage);
const AdminPartnerships = lazy(() => import("./pages/admin/AdminPartnerships"));
const CatalogDiagnostic = lazy(() => import("./pages/CatalogDiagnostic"));
const Confidentialite = lazy(() => import("./pages/Confidentialite"));
const SuppressionCompte = lazy(() => import("./pages/SuppressionCompte"));

import { AdminGuard } from "@/components/auth/AdminGuard";
import { ErrorBoundary } from "@/components/ErrorBoundary";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Aggressive caching for instant back-navigation & route reuse
      staleTime: 5 * 60 * 1000, // 5 min — data is "fresh" for 5 min, no auto-refetch
      gcTime: 30 * 60 * 1000, // 30 min — keep in memory for snappy returns
      refetchOnWindowFocus: false,
      refetchOnReconnect: true,
      retry: 1,
    },
  },
});

// Pre-load image cache index at startup for instant lookups on native
warmUpCache().catch(() => {});

const ROUTE_VISUAL_HOLD_CLASS = "route-visual-hold";
let routeVisualHoldTimeout: number | null = null;

function holdRouteVisuals(timeout = 2500) {
  document.documentElement.classList.add(ROUTE_VISUAL_HOLD_CLASS);
  if (routeVisualHoldTimeout !== null) {
    window.clearTimeout(routeVisualHoldTimeout);
  }
  routeVisualHoldTimeout = window.setTimeout(() => {
    document.documentElement.classList.remove(ROUTE_VISUAL_HOLD_CLASS);
    routeVisualHoldTimeout = null;
  }, timeout);
}

function releaseRouteVisuals() {
  if (routeVisualHoldTimeout !== null) {
    window.clearTimeout(routeVisualHoldTimeout);
    routeVisualHoldTimeout = null;
  }
  document.documentElement.classList.remove(ROUTE_VISUAL_HOLD_CLASS);
}

function releaseRouteVisualsAfterPaint(delay = 180) {
  if (routeVisualHoldTimeout !== null) {
    window.clearTimeout(routeVisualHoldTimeout);
    routeVisualHoldTimeout = null;
  }
  window.requestAnimationFrame(() => {
    window.requestAnimationFrame(() => {
      routeVisualHoldTimeout = window.setTimeout(() => {
        releaseRouteVisuals();
      }, delay);
    });
  });
}

// Remonte tout en haut de la page, de toutes les façons que les navigateurs comprennent.
// Safari (iPhone) ignore parfois window.scrollTo : pendant un défilement par inertie, ou quand
// html/body ont un overflow (overflow-x: hidden) et que c'est body qui défile réellement.
function forceScrollTop() {
  try {
    window.scrollTo(0, 0);
  } catch {
    // très vieux navigateurs : on continue avec les autres méthodes
  }
  document.documentElement.scrollTop = 0;
  if (document.body) document.body.scrollTop = 0;
}

// Arrivée sur une nouvelle page : en haut tout de suite, puis de nouveau après l'affichage
// (couverture, texte) pour Safari, sauf si la personne a commencé à faire défiler elle-même.
// Renvoie une fonction d'annulation.
function scrollTopAndKeep(): () => void {
  forceScrollTop();
  let userMoved = false;
  const onUserInput = () => { userMoved = true; };
  const inputEvents = ["touchstart", "wheel", "keydown", "mousedown"] as const;
  inputEvents.forEach((e) => window.addEventListener(e, onUserInput, { passive: true, capture: true }));
  const timers: number[] = [];
  let raf1 = 0;
  let raf2 = 0;
  const again = () => {
    if (!userMoved && (window.scrollY > 0 || document.body.scrollTop > 0)) forceScrollTop();
  };
  raf1 = window.requestAnimationFrame(() => {
    again();
    raf2 = window.requestAnimationFrame(again);
  });
  [80, 250, 600].forEach((ms) => timers.push(window.setTimeout(again, ms)));
  const stop = () => {
    window.cancelAnimationFrame(raf1);
    window.cancelAnimationFrame(raf2);
    timers.forEach((t) => window.clearTimeout(t));
    inputEvents.forEach((e) => window.removeEventListener(e, onUserInput, { capture: true }));
  };
  timers.push(window.setTimeout(stop, 700));
  return stop;
}

function ScrollManager({ location }: { location: ReturnType<typeof useLocation> }) {
  const { pathname, search, key } = location;
  const routeId = `${pathname}${search}`;
  const navType = useNavigationType();
  const prevRef = useRef({ pathname, search, key });
  const lastScrollYRef = useRef(0);
  const isRestoringRef = useRef(false);
  const rafRef = useRef<number | null>(null);
  const cancelRestoreRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (!("scrollRestoration" in window.history)) return;

    const previous = window.history.scrollRestoration;
    window.history.scrollRestoration = "manual";

    return () => {
      window.history.scrollRestoration = previous;
    };
  }, []);

  useLayoutEffect(() => {
    const prev = prevRef.current;
    // Cancel any in-flight restoration
    if (cancelRestoreRef.current) {
      cancelRestoreRef.current();
      cancelRestoreRef.current = null;
    }
    const routeChanged = prev.pathname !== pathname || prev.search !== search || prev.key !== key;
    if (routeChanged) {
      holdRouteVisuals(3000);
    }
    prevRef.current = { pathname, search, key };

    if (routeChanged && prev.pathname) {
      saveScrollPosition(prev.key, `${prev.pathname}${prev.search}`, lastScrollYRef.current);
    }

    const navState = location.state as {
      restoredFromPublication?: boolean;
      returnKey?: string | null;
      restoreScroll?: boolean;
    } | null;
    const isReturnFromPublication = Boolean(navState?.restoredFromPublication);
    // Boutons « Retour » (ex. administration) : retrouver la position quittée sur la page d'arrivée.
    const shouldRestore = navType === "POP" || isReturnFromPublication || Boolean(navState?.restoreScroll);

    if (shouldRestore) {
      const restoreKey = (isReturnFromPublication || navState?.restoreScroll) && navState?.returnKey ? navState.returnKey : key;
      const savedY = getSavedScrollPosition(restoreKey, routeId);

      isRestoringRef.current = true;
      if (savedY > 0) {
        holdRouteVisuals(8000);
        let cancelled = false;
        let resizeObserver: ResizeObserver | null = null;
        let mutationObserver: MutationObserver | null = null;
        let settleTimeout: number | null = null;
        let hardTimeout: number | null = null;
        // La page peut encore bouger juste après le retour (rubrique qui se charge au-dessus) : on garde
        // la position pendant un instant, sauf si la personne fait défiler elle-même.
        const inputEvents = ["touchstart", "wheel", "keydown", "mousedown"] as const;
        const onUserInput = () => cleanup();
        inputEvents.forEach((e) => window.addEventListener(e, onUserInput, { passive: true, capture: true }));

        const cleanup = () => {
          inputEvents.forEach((e) => window.removeEventListener(e, onUserInput, { capture: true }));
          cancelled = true;
          if (rafRef.current !== null) {
            window.cancelAnimationFrame(rafRef.current);
            rafRef.current = null;
          }
          if (settleTimeout !== null) {
            window.clearTimeout(settleTimeout);
            settleTimeout = null;
          }
          if (hardTimeout !== null) {
            window.clearTimeout(hardTimeout);
            hardTimeout = null;
          }
          resizeObserver?.disconnect();
          mutationObserver?.disconnect();
          isRestoringRef.current = false;
          releaseRouteVisuals();
        };

        const attemptScroll = () => {
          if (cancelled) return;
          const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
          const target = Math.min(savedY, maxScroll);

          // Only correct if we've drifted away from savedY (don't pull back down
          // from a position the user can't actually reach yet).
          if (Math.abs(window.scrollY - target) > 2) {
            window.scrollTo(0, target);
          }

          lastScrollYRef.current = target;

          if (maxScroll >= savedY) {
            releaseRouteVisualsAfterPaint();
            settleTimeout ??= window.setTimeout(() => {
              if (!cancelled) cleanup();
            }, 1500);
          }
        };

        // Synchronous first scroll BEFORE paint to avoid the "flash to top" jump.
        attemptScroll();

        // Synchronous: observers (ResizeObserver, MutationObserver) fire BEFORE
        // the next paint, so scrolling immediately inside their callbacks
        // prevents any visible "jump up then down" flash as content grows.
        const scheduleAttempt = () => {
          if (cancelled) return;
          attemptScroll();
        };

        if (typeof ResizeObserver !== "undefined") {
          resizeObserver = new ResizeObserver(() => {
            scheduleAttempt();
          });
          resizeObserver.observe(document.documentElement);
          if (document.body) {
            resizeObserver.observe(document.body);
          }
        }

        if (typeof MutationObserver !== "undefined" && document.body) {
          mutationObserver = new MutationObserver(() => {
            scheduleAttempt();
          });
          mutationObserver.observe(document.body, {
            childList: true,
            subtree: true,
            attributes: true,
          });
        }

        hardTimeout = window.setTimeout(() => {
          if (!cancelled) {
            cleanup();
          }
        }, 8000);

        cancelRestoreRef.current = () => {
          cancelled = true;
          cleanup();
        };
      } else if (!isReturnFromPublication) {
        window.scrollTo({ top: 0, left: 0, behavior: "instant" as ScrollBehavior });
        lastScrollYRef.current = 0;
        isRestoringRef.current = false;
        releaseRouteVisualsAfterPaint();
      } else {
        isRestoringRef.current = false;
        releaseRouteVisualsAfterPaint();
      }
    } else if (prev.pathname !== pathname || prev.search !== search) {
      cancelRestoreRef.current = scrollTopAndKeep();
      lastScrollYRef.current = 0;
      releaseRouteVisualsAfterPaint();
    }

    return () => {
      if (cancelRestoreRef.current) {
        cancelRestoreRef.current();
        cancelRestoreRef.current = null;
      }
    };
  }, [pathname, search, key, navType, routeId, location.state]);

  // Continuously save scroll position, but not during restoration
  useEffect(() => {
    lastScrollYRef.current = window.scrollY;

    const handleScroll = () => {
      lastScrollYRef.current = window.scrollY;
      // Juste après un changement de page, ce gestionnaire peut encore porter l'ancienne adresse :
      // ne pas écraser la position de la page quittée par la remontée en haut de la nouvelle.
      if (`${window.location.pathname}${window.location.search}` !== routeId) return;
      if (!isRestoringRef.current) {
        saveScrollPosition(key, routeId, window.scrollY);
      }
    };
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, [routeId, key]);

  return null;
}

/** Retient la page actuelle : boutons « Retour » et retour au même endroit après la connexion. */
function VisitTracker({ location }: { location: ReturnType<typeof useLocation> }) {
  const path = `${location.pathname}${location.search}${location.hash}`;
  useLayoutEffect(() => {
    recordVisit(path);
    rememberReturn();
  }, [path, location.key]);
  // Page « Visiteurs » de l'administration : une page vue par changement d'adresse (sans ?…#…).
  useEffect(() => { recordSiteVisit(location.pathname); }, [location.pathname]);
  return null;
}

function PublicationRoute() {
  const location = useLocation();

  return <Publication key={location.pathname} />;
}

function PageLoader() {
  return null;
}

function NavigationWarmup() {
  const { user, authReady } = useAuth();
  const userId = user?.id;
  useEffect(() => {
    if (!authReady) return;
    // Rangée « Pour vous » de la bibliothèque (12 ouvrages) prête avant le premier clic.
    const timer = window.setTimeout(() => void queryClient.prefetchQuery(recommendationsQuery(userId, 12)), 2500);
    return () => window.clearTimeout(timer);
  }, [authReady, userId]);

  useEffect(() => {
    preloadCommonRoutes();
    const heroTimer = window.setTimeout(preloadMenuContent, 2500);

    // Global prefetch: any internal <a> link warms its route bundle on
    // hover / focus / touch so the next click feels instant.
    let prefetchRouteFn: ((to: string) => void) | null = null;
    import("@/lib/route-preload").then((m) => {
      prefetchRouteFn = m.prefetchRoute;
    });

    const extractPath = (target: EventTarget | null): string | null => {
      if (!(target instanceof Element)) return null;
      const anchor = target.closest("a");
      if (!anchor) return null;
      const href = anchor.getAttribute("href");
      if (!href || href.startsWith("#") || href.startsWith("mailto:") || href.startsWith("tel:")) {
        return null;
      }
      try {
        const url = new URL(href, window.location.origin);
        if (url.origin !== window.location.origin) return null;
        return url.pathname;
      } catch {
        return null;
      }
    };

    // Vers la page Connexion : charger aussi tout de suite le bouton Google (sinon léger délai).
    const warmGoogle = (path: string | null) => {
      if (path === "/auth") void import("@/lib/google-gsi").then((m) => m.preloadGoogleSignIn());
    };

    const handler = (e: Event) => {
      const path = extractPath(e.target);
      if (path && prefetchRouteFn) prefetchRouteFn(path);
      warmGoogle(path);
    };

    const prepareBeforeNavigation = (e: Event) => {
      const path = extractPath(e.target);
      if (!path) return;
      warmGoogle(path);
      const currentPath = `${window.location.pathname}${window.location.search}`;
      if (path !== currentPath) void ensureNavigationReady(path);
    };

    document.addEventListener("mouseover", handler, { passive: true });
    document.addEventListener("focusin", handler, { passive: true });
    document.addEventListener("touchstart", handler, { passive: true });
    document.addEventListener("pointerdown", prepareBeforeNavigation, { capture: true, passive: true });

    return () => {
      window.clearTimeout(heroTimer);
      document.removeEventListener("mouseover", handler);
      document.removeEventListener("focusin", handler);
      document.removeEventListener("touchstart", handler);
      document.removeEventListener("pointerdown", prepareBeforeNavigation, { capture: true });
    };
  }, []);

  return null;
}

function AnimatedRoutes() {
  const location = useLocation();

  return (
    <>
      <ScrollManager location={location} />
      <VisitTracker location={location} />
      <ErrorBoundary resetKey={location.key}>
      <Suspense fallback={<PageLoader />}>
        <Routes>
          <Route path="/" element={<Index />} />
          <Route path="/bibliotheque" element={<Bibliotheque />} />
          <Route path="/diagnostic-catalogue" element={<CatalogDiagnostic />} />
          <Route path="/publication/:id" element={<PublicationRoute />} />
          <Route path="/livre/:slug" element={<PublicationRoute />} />
          <Route path="/memoire/:slug" element={<PublicationRoute />} />
          <Route path="/tfc/:slug" element={<PublicationRoute />} />
          <Route path="/article/:slug" element={<PublicationRoute />} />
          <Route path="/auteur/:slug" element={<Auteur />} />
          <Route path="/a-propos" element={<APropos />} />
          <Route path="/contact" element={<Contact />} />
          <Route path="/auth" element={<Auth />} />
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route path="/profil" element={<Profil />} />
          <Route path="/profil/notes" element={<MesNotes />} />
          <Route path="/abonnement" element={<Abonnement />} />
          <Route path="/abonnement/payer" element={<AbonnementPaiement />} />
          <Route path="/abonnement/retour" element={<AbonnementRetour />} />
          <Route path="/abonnement/retour/:ref" element={<AbonnementRetour />} />
          <Route path="/abonnement/retour/:ref/annule" element={<AbonnementRetour />} />
          <Route path="/admin" element={<AdminLogin />} />
          <Route path="/admin/dashboard" element={<AdminGuard><AdminDashboard /></AdminGuard>} />
          <Route path="/admin/messages" element={<AdminGuard><AdminMessages /></AdminGuard>} />
          <Route path="/admin/settings" element={<AdminGuard><AdminSettings /></AdminGuard>} />
          <Route path="/admin/users" element={<AdminGuard><AdminUsers /></AdminGuard>} />
          <Route path="/admin/publication/:id" element={<AdminGuard><PublicationForm /></AdminGuard>} />
          <Route path="/admin/devices" element={<AdminGuard><AdminDevices /></AdminGuard>} />
          <Route path="/admin/submissions" element={<AdminGuard><AdminSubmissions /></AdminGuard>} />
          <Route path="/depot-memoire" element={<DepotMemoire />} />
          <Route path="/espace-auteur" element={<EspaceAuteur />} />
          <Route path="/guide-auteur" element={<GuideAuteur />} />
          <Route path="/guide-article" element={<GuideArticle />} />
          <Route path="/partenariat-universites" element={<GuidePartenariat />} />
          <Route path="/catalogue" element={<Catalogue />} />
          <Route path="/chat" element={<Chat />} />
          <Route path="/telecharger/:token" element={<Telecharger />} />
          <Route path="/installer" element={<NotFound />} />
          <Route path="/verify/:number" element={<VerifyCertificate />} />
          <Route path="/verification" element={<VerifyHome />} />
          <Route path="/confidentialite" element={<Confidentialite />} />
          <Route path="/suppression-compte" element={<SuppressionCompte />} />
          <Route path="/admin/certificates" element={<AdminGuard><AdminCertificates /></AdminGuard>} />
          <Route path="/admin/authors" element={<AdminGuard><AdminAuthors /></AdminGuard>} />
          <Route path="/admin/premium" element={<AdminGuard><AdminPremium /></AdminGuard>} />
          <Route path="/admin/seo" element={<AdminGuard><AdminSeo /></AdminGuard>} />
          <Route path="/admin/telechargements" element={<AdminGuard><AdminDownloads /></AdminGuard>} />
          <Route path="/admin/visiteurs" element={<AdminGuard><AdminVisitors /></AdminGuard>} />
          <Route path="/admin/partenariats" element={<AdminGuard><AdminPartnerships /></AdminGuard>} />
          <Route path="/admin/moderation" element={<AdminGuard><AdminModeration /></AdminGuard>} />
          <Route path="/admin/auth-logs" element={<AdminGuard><AdminAuthLogs /></AdminGuard>} />
          <Route path="/admin/espace-auteurs" element={<AdminGuard><AdminAuthorProgram /></AdminGuard>} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </Suspense>
      </ErrorBoundary>
    </>
  );
}

const App = () => (
  <ErrorBoundary>
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <ThemeProvider>
          <LanguageProvider>
            <TooltipProvider>
              <Toaster />
              <Sonner />
              <PushNotificationInit />
              {/* startTransition : la page actuelle reste affichée jusqu'à ce que la suivante soit prête (pas d'écran blanc). */}
              <BrowserRouter future={{ v7_startTransition: true }}>
                <NavigationWarmup />
                <AnimatedRoutes />
                <WelcomeDialogs />
                <SignupInviteHost />
              </BrowserRouter>
            </TooltipProvider>
          </LanguageProvider>
        </ThemeProvider>
      </AuthProvider>
    </QueryClientProvider>
  </ErrorBoundary>
);

export default App;
