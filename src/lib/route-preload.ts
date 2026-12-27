import heroLibraryImage from "@/assets/hero-library.webp";
import heroBibliothequeImage from "@/assets/hero-bibliotheque.webp";
import heroAProposImage from "@/assets/hero-apropos.webp";
import heroContactImage from "@/assets/hero-contact.webp";
import { fetchChatMessages, lastChatMessages, rememberChatMessages } from "@/lib/chat-messages";
import { preloadImage } from "@/components/ui/cached-image";

export const loadBibliothequePage = () => import("@/pages/Bibliotheque");
export const loadPublicationPage = () => import("@/pages/Publication");
export const loadAProposPage = () => import("@/pages/APropos");
export const loadContactPage = () => import("@/pages/Contact");
export const loadAuthPage = () => import("@/pages/Auth");
export const loadResetPasswordPage = () => import("@/pages/ResetPassword");
export const loadProfilPage = () => import("@/pages/Profil");
export const loadAbonnementPage = () => import("@/pages/Abonnement");
export const loadAdminLoginPage = () => import("@/pages/admin/AdminLogin");
export const loadAdminDashboardPage = () => import("@/pages/admin/AdminDashboard");
export const loadAdminMessagesPage = () => import("@/pages/admin/AdminMessages");
export const loadAdminSettingsPage = () => import("@/pages/admin/AdminSettings");
export const loadAdminUsersPage = () => import("@/pages/admin/AdminUsers");
export const loadPublicationFormPage = () => import("@/pages/admin/PublicationForm");
export const loadAdminDevicesPage = () => import("@/pages/admin/AdminDevices");
export const loadAdminSubmissionsPage = () => import("@/pages/admin/AdminSubmissions");
export const loadDepotMemoirePage = () => import("@/pages/DepotMemoire");
export const loadChatPage = () => import("@/pages/Chat");
export const loadEspaceAuteurPage = () => import("@/pages/EspaceAuteur");
export const loadGuideAuteurPage = () => import("@/pages/GuideAuteur");
export const loadGuideArticlePage = () => import("@/pages/GuideArticle");
export const loadGuidePartenariatPage = () => import("@/pages/GuidePartenariat");
export const loadCataloguePage = () => import("@/pages/Catalogue");
export const loadAdminAuthorProgramPage = () => import("@/pages/admin/AdminAuthorProgram");

export const loadConfidentialitePage = () => import("@/pages/Confidentialite");
export const loadMesNotesPage = () => import("@/pages/MesNotes");
export const loadAbonnementPaiementPage = () => import("@/pages/AbonnementPaiement");
export const loadNotFoundPage = () => import("@/pages/NotFound");
export const loadAdminCertificatesPage = () => import("@/pages/admin/AdminCertificates");
export const loadAdminAuthorsPage = () => import("@/pages/admin/AdminAuthors");
export const loadAdminPremiumPage = () => import("@/pages/admin/AdminPremium");
export const loadAdminSeoPage = () => import("@/pages/admin/AdminSeo");
export const loadAdminAuthLogsPage = () => import("@/pages/admin/AdminAuthLogs");
export const loadAdminVisitorsPage = () => import("@/pages/admin/AdminVisitors");
export const loadAuteurPage = () => import("@/pages/Auteur");
export const loadVerifyCertificatePage = () => import("@/pages/VerifyCertificate");
export const loadVerifyHomePage = () => import("@/pages/VerifyHome");
export const loadCatalogDiagnosticPage = () => import("@/pages/CatalogDiagnostic");

export function preloadAdminRoutes() {
  void Promise.allSettled([
    loadAdminDashboardPage(),
    loadAdminMessagesPage(),
    loadAdminSettingsPage(),
    loadAdminUsersPage(),
    loadAdminDevicesPage(),
    loadAdminSubmissionsPage(),
    loadPublicationFormPage(),
    loadAdminCertificatesPage(),
    loadAdminSeoPage(),
    loadAdminAuthLogsPage(),
    loadAdminAuthorProgramPage(),
    loadAdminVisitorsPage(),
  ]);
}

export function preloadCommonRoutes() {
  void Promise.allSettled([
    loadBibliothequePage(),
    loadPublicationPage(),
    loadProfilPage(),
    loadAProposPage(),
    loadContactPage(),
    loadAuthPage(),
    loadAbonnementPage(),
    loadChatPage(),
    loadDepotMemoirePage(),
    
    loadResetPasswordPage(),
    loadNotFoundPage(),
    loadAuteurPage(),
    loadVerifyHomePage(),
    loadVerifyCertificatePage(),
    loadCatalogDiagnosticPage(),
    loadCataloguePage(),
    loadGuideAuteurPage(),
    loadGuideArticlePage(),
    loadGuidePartenariatPage(),
    loadEspaceAuteurPage(),
    loadConfidentialitePage(),
    loadMesNotesPage(),
    loadAbonnementPaiementPage(),
  ]);
}

function preloadChat() {
  if (!lastChatMessages()) void fetchChatMessages().then((list) => { if (list && !lastChatMessages()) rememberChatMessages(list); });
}

/** Photos d'en-tête et messages du Chat pour les pages du menu, chargés au calme (pas en mode économie de données). */
export function preloadMenuContent() {
  const c = (navigator as Navigator & { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
  if (c?.saveData || /2g/.test(c?.effectiveType ?? "")) return;
  preloadChat();
  new Set(ROUTE_ASSETS.flatMap(([, urls]) => urls)).forEach((url) => { preloadImage(url).catch(() => {}); });
}

export function preloadPublicationFlow() {
  void Promise.allSettled([
    loadPublicationPage(),
    loadBibliothequePage(),
  ]);
}

// Map a path prefix to its loader. Used by NavLink hover/focus/touch prefetch
// so that any in-app link warms up its bundle before the user clicks.
const PREFIX_LOADERS: Array<[string, () => Promise<unknown>]> = [
  ["/bibliotheque", loadBibliothequePage],
  ["/publication/", loadPublicationPage],
  ["/livre/", loadPublicationPage],
  ["/memoire/", loadPublicationPage],
  ["/tfc/", loadPublicationPage],
  ["/article/", loadPublicationPage],
  ["/auteur/", loadAuteurPage],
  ["/a-propos", loadAProposPage],
  ["/contact", loadContactPage],
  ["/auth", loadAuthPage],
  ["/reset-password", loadResetPasswordPage],
  ["/profil/notes", loadMesNotesPage],
  ["/profil", loadProfilPage],
  ["/abonnement/payer", loadAbonnementPaiementPage],
  ["/abonnement", loadAbonnementPage],
  ["/confidentialite", loadConfidentialitePage],
  ["/admin/dashboard", loadAdminDashboardPage],
  ["/admin/messages", loadAdminMessagesPage],
  ["/admin/settings", loadAdminSettingsPage],
  ["/admin/users", loadAdminUsersPage],
  ["/admin/publication/", loadPublicationFormPage],
  ["/admin/devices", loadAdminDevicesPage],
  ["/admin/submissions", loadAdminSubmissionsPage],
  ["/admin/certificates", loadAdminCertificatesPage],
  ["/admin/authors", loadAdminAuthorsPage],
  ["/admin/premium", loadAdminPremiumPage],
  ["/admin/seo", loadAdminSeoPage],
  ["/admin/auth-logs", loadAdminAuthLogsPage],
  ["/admin/visiteurs", loadAdminVisitorsPage],
  ["/admin/espace-auteurs", loadAdminAuthorProgramPage],
  ["/admin", loadAdminLoginPage],
  ["/depot-memoire", loadDepotMemoirePage],
  ["/espace-auteur", loadEspaceAuteurPage],
  ["/guide-auteur", loadGuideAuteurPage],
  ["/guide-article", loadGuideArticlePage],
  ["/partenariat-universites", loadGuidePartenariatPage],
  ["/catalogue", loadCataloguePage],
  ["/chat", loadChatPage],
  
  ["/verify/", loadVerifyCertificatePage],
  ["/verification", loadVerifyHomePage],
  ["/diagnostic-catalogue", loadCatalogDiagnosticPage],
];

const warmed = new Set<string>();
const warming = new Map<string, Promise<void>>();

const ROUTE_ASSETS: Array<[string, string[]]> = [
  ["/bibliotheque", [heroBibliothequeImage]],
  ["/", [heroLibraryImage]],
  ["/a-propos", [heroAProposImage]],
  ["/contact", [heroContactImage]],
  ["/confidentialite", [heroBibliothequeImage]],
  ["/guide-auteur", [heroLibraryImage]],
  ["/guide-article", [heroLibraryImage]],
  ["/partenariat-universites", [heroLibraryImage]],
];

function getRouteLoader(to: string) {
  if (!to || typeof to !== "string") return;
  const path = to.split("?")[0].split("#")[0];
  return [...PREFIX_LOADERS]
    .sort((a, b) => b[0].length - a[0].length)
    .find(([prefix]) => path === prefix || path.startsWith(prefix));
}

export function ensureRouteReady(to: string) {
  if (!to || typeof to !== "string") return Promise.resolve();

  const path = to.split("?")[0].split("#")[0];
  if (warmed.has(path)) return Promise.resolve();

  const inflight = warming.get(path);
  if (inflight) return inflight;

  const match = getRouteLoader(path);
  if (!match) return Promise.resolve();

  const promise = match[1]()
    .then(() => {
      warmed.add(path);
    })
    .catch((error) => {
      warmed.delete(path);
      throw error;
    })
    .finally(() => {
      warming.delete(path);
    });

  warming.set(path, promise);
  return promise;
}

export function ensureRouteAssetsReady(to: string) {
  const path = to.split("?")[0].split("#")[0] || "/";
  if (path === "/chat") preloadChat();
  const match = ROUTE_ASSETS.find(([route]) => route === path);
  if (!match) return Promise.resolve();
  // Photo d'en-tête prête avant d'ouvrir la page, sans jamais retenir la personne plus d'une seconde.
  return Promise.race([
    Promise.allSettled(match[1].map((url) => preloadImage(url))).then(() => undefined),
    new Promise<void>((resolve) => setTimeout(resolve, 1000)),
  ]);
}

export function ensureNavigationReady(to: string) {
  return Promise.allSettled([ensureRouteReady(to), ensureRouteAssetsReady(to)]).then(() => undefined);
}

export function prefetchRoute(to: string) {
  void ensureNavigationReady(to).catch(() => {
    const path = to.split("?")[0].split("#")[0];
    warming.delete(path);
  });
}
