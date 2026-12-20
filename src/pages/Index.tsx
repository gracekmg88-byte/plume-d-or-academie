import { useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, Book, BookOpen, Users, Award, WifiOff, RefreshCw, FolderDown, GraduationCap, FileText, Newspaper } from "lucide-react";
import { Layout } from "@/components/layout/Layout";
import { Button } from "@/components/ui/button";
import { PublicationCard } from "@/components/publications/PublicationCard";
import { usePublications } from "@/hooks/usePublications";
import { preloadImages } from "@/components/ui/cached-image";
import { preloadAndCacheImages } from "@/lib/image-cache";
import { useLanguage } from "@/contexts/LanguageContext";
import { useAuth } from "@/hooks/useAuth";
import { useOnlineStatus } from "@/hooks/useOffline";
import { useHomepageLayout } from "@/hooks/useHomepageLayout";
import { usePublicationsRealtime } from "@/hooks/usePublicationsRealtime";
import { ContinueReadingSection } from "@/components/home/ContinueReadingSection";
import { RecommendationsSection } from "@/components/home/RecommendationsSection";
import { SEO } from "@/components/seo/SEO";
import { FeaturedCarousel } from "@/components/home/FeaturedCarousel";
import heroImage from "@/assets/hero-library.webp";

export default function Index() {
  const isOnline = useOnlineStatus();
  const navigate = useNavigate();
  const { data: publications, isLoading, isError, refetch, isShowingCachedList } = usePublications();
  const { t } = useLanguage();
  const { user } = useAuth();
  const { layout: homepageLayout, ready: layoutReady } = useHomepageLayout();
  usePublicationsRealtime(isOnline);

  // Chaque disposition suit exactement sa description dans l'admin (HOMEPAGE_LAYOUT_OPTIONS) :
  // - complet : carrousel, stats, recommandations, 4 récentes, fonctionnalités, CTA
  // - epure : carrousel, recommandations, 6 récentes (pas de fonctionnalités ni de CTA)
  // - magazine : récentes en « une » (vedette + grille), avec carrousel, recommandations et CTA
  // - focus-catalogue : 8 récentes mises en avant, sans carrousel
  const recentCount = homepageLayout === "focus-catalogue" ? 8 : homepageLayout === "epure" ? 6 : 4;
  const recentPublications = publications?.slice(0, recentCount) || [];
  // Sections affichées seulement une fois la disposition connue (sinon elles « flashent »).
  const showStats = layoutReady && homepageLayout === "complet";
  const showFeatures = layoutReady && homepageLayout === "complet";
  const showCTA = layoutReady && (homepageLayout === "complet" || homepageLayout === "magazine");
  const showCarousel = layoutReady && homepageLayout !== "focus-catalogue";
  const showRecommendations = layoutReady && homepageLayout !== "focus-catalogue";

  // Statistiques réelles, calculées à partir des publications déjà chargées (aucune requête de plus).
  const countBy = (category: string) => publications?.filter((p) => p.category === category).length ?? 0;
  const stats = [
    { icon: Book, label: t("stats.books"), value: countBy("livre") },
    { icon: GraduationCap, label: t("stats.memoirs"), value: countBy("memoire") },
    { icon: FileText, label: t("stats.tfc"), value: countBy("tfc") },
    { icon: Newspaper, label: t("stats.articles"), value: countBy("article") },
  ];
  const recentAsMagazine = homepageLayout === "magazine";
  const recentGridCols = homepageLayout === "focus-catalogue"
    ? "grid-cols-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4"
    : homepageLayout === "epure"
      ? "grid-cols-2 sm:grid-cols-2 lg:grid-cols-3"
      : "grid-cols-2 sm:grid-cols-2 lg:grid-cols-4";
  const skeletonCount = homepageLayout === "focus-catalogue" ? 8 : homepageLayout === "epure" ? 6 : 4;

  const features = [
    { icon: BookOpen, title: t("features.freeAccess"), description: t("features.freeAccessDesc") },
    { icon: Users, title: t("features.resources"), description: t("features.resourcesDesc") },
    { icon: Award, title: t("features.quality"), description: t("features.qualityDesc") },
  ];

  useEffect(() => {
    if (publications?.length) {
      const urls = publications
        .slice(0, 8)
        .map((p) => p.cover_image_url)
        .filter((url): url is string => !!url);
      preloadImages(urls);
      preloadAndCacheImages(urls);
    }
  }, [publications]);

  return (
    <Layout>
      <SEO
        title="KMG Bibliothèque Numérique — livres, mémoires, TFC et articles"
        description="Livres, mémoires, TFC et articles académiques en ligne et hors-ligne, dont de nombreux documents gratuits. Plateforme francophone éditée par KMG Multi Services."
        path="/"
        jsonLd={[
          {
            "@context": "https://schema.org",
            "@type": "WebSite",
            name: "KMG Bibliothèque",
            url: "https://www.kmgbibliotheque.com/",
            potentialAction: {
              "@type": "SearchAction",
              target: "https://www.kmgbibliotheque.com/bibliotheque?search={query}",
              "query-input": "required name=query",
            },
          },
          {
            "@context": "https://schema.org",
            "@type": "Organization",
            name: "KMG Multi Services",
            url: "https://www.kmgbibliotheque.com/",
            logo: "https://www.kmgbibliotheque.com/pwa-512x512.png",
            email: "kmgmultiservices98@gmail.com",
            telephone: "+243998102000",
          },
        ]}
      />
      {/* Hero Section */}
      <section className="relative overflow-hidden">
        <div className="absolute inset-0 bg-secondary">
          <img src={heroImage} alt="Bibliothèque académique" className="h-full w-full object-cover" loading="eager" decoding="sync" />
          <div className="absolute inset-0 bg-gradient-to-r from-secondary/95 via-secondary/80 to-secondary/60" />
        </div>
        <div className="relative container py-20 md:py-32 lg:py-40">
          <div className="max-w-2xl space-y-6">
            <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-primary/20 text-secondary-foreground border border-primary/30">
              <Book className="h-4 w-4" />
              <span className="text-sm font-medium">{t("hero.badge")}</span>
            </div>
            <h1 className="font-serif text-4xl md:text-5xl lg:text-6xl font-bold text-secondary-foreground leading-tight">
              {t("hero.title")} <span className="text-primary">{t("hero.titleAccent")}</span>
            </h1>
            <p className="text-lg md:text-xl text-secondary-foreground/80 leading-relaxed">{t("hero.description")}</p>
            <div className="flex flex-wrap gap-4 pt-4">
              <Link to="/bibliotheque">
                <Button size="lg" className="gap-2 shadow-lg">
                  {t("hero.cta")}
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </Link>
              <Link to="/a-propos">
                <Button size="lg" variant="outline" className="bg-secondary-foreground/10 border-secondary-foreground/20 text-secondary-foreground hover:bg-secondary-foreground/20">
                  {t("hero.learnMore")}
                </Button>
              </Link>
            </div>
          </div>
        </div>
        <div className="relative bg-secondary/90 py-3 text-center">
          <span className="text-sm md:text-base tracking-[0.25em] uppercase font-serif text-secondary-foreground/70">
            {t("hero.badge")}
          </span>
        </div>
      </section>

      {/* Featured Carousel - top of homepage */}
      {isOnline && showCarousel && <FeaturedCarousel />}

      {/* Stats - disposition « Complet » uniquement */}
      {isOnline && showStats && !isLoading && (publications?.length ?? 0) > 0 && (
        <section className="py-12 bg-card border-y border-border">
          <div className="container">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-8">
              {stats.map((stat) => {
                const Icon = stat.icon;
                return (
                  <div key={stat.label} className="text-center space-y-2">
                    <Icon className="h-8 w-8 mx-auto text-primary" />
                    <div className="font-serif text-3xl md:text-4xl font-bold text-foreground">
                      {stat.value.toLocaleString("fr-FR")}
                    </div>
                    <div className="text-sm text-muted-foreground">{stat.label}</div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {/* Continue Reading - only for logged-in users & online */}
      {isOnline && user && <ContinueReadingSection />}

      {/* Recommendations - only online */}
      {isOnline && showRecommendations && <RecommendationsSection />}

      {/* Offline notice */}
      {!isOnline && (
        <section className="relative py-16 md:py-24 overflow-hidden">
          <div className="absolute inset-0">
            <img src={heroImage} alt="" className="h-full w-full object-cover" />
            <div className="absolute inset-0 bg-background/90 dark:bg-background/95 backdrop-blur-sm" />
          </div>
          <div className="relative container">
            <div className="text-center py-8 max-w-md mx-auto">
              <WifiOff className="h-16 w-16 mx-auto mb-4 text-destructive/50" />
              <h2 className="font-serif text-2xl font-semibold text-foreground mb-2">
                ⚠️ {t("library.noConnection")}
              </h2>
              <p className="text-muted-foreground mb-2">
                {t("library.noConnectionDesc")}
              </p>
              <p className="text-muted-foreground text-sm mb-6">
                {t("library.noConnectionHint")}
              </p>
              <div className="flex flex-col sm:flex-row gap-3 justify-center">
                <Button onClick={() => window.location.reload()} variant="default">
                  <RefreshCw className="h-4 w-4" />
                  {t("library.retry")}
                </Button>
                <Button onClick={() => navigate("/profil")} variant="outline">
                  <FolderDown className="h-4 w-4" />
                  {t("library.viewOfflineDocs")}
                </Button>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Features Section */}
      {showFeatures && (
        <section className="py-16 md:py-24 bg-background">
          <div className="container">
            <div className="text-center max-w-2xl mx-auto mb-12">
              <h2 className="font-serif text-3xl md:text-4xl font-bold text-foreground mb-4">{t("features.title")}</h2>
              <p className="text-muted-foreground leading-relaxed">{t("features.subtitle")}</p>
            </div>
            <div className="grid md:grid-cols-3 gap-8">
              {features.map((feature) => {
                const Icon = feature.icon;
                return (
                  <div key={feature.title} className="group p-6 rounded-xl bg-card border border-border hover:shadow-elegant transition-all duration-300">
                    <div className="h-12 w-12 rounded-lg bg-primary/10 flex items-center justify-center mb-4 group-hover:bg-primary group-hover:text-primary-foreground transition-colors">
                      <Icon className="h-6 w-6 text-primary group-hover:text-primary-foreground" />
                    </div>
                    <h3 className="font-serif text-xl font-semibold text-foreground mb-2">{feature.title}</h3>
                    <p className="text-muted-foreground leading-relaxed">{feature.description}</p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {/* Recent Publications - only online */}
      {isOnline && (
        <section className="py-16 md:py-24 bg-parchment">
          <div className="container">
            <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4 mb-12">
              <div>
                <h2 className="font-serif text-3xl md:text-4xl font-bold text-foreground mb-2">{t("recent.title")}</h2>
                <p className="text-muted-foreground">{t("recent.subtitle")}</p>
              </div>
              <Link to="/bibliotheque">
                <Button variant="outline" className="gap-2">
                  {t("recent.viewAll")}
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </Link>
            </div>
            {isShowingCachedList && (
              <div className="mb-6 flex items-center gap-3 rounded-lg border border-border bg-card px-4 py-3 text-sm text-muted-foreground" role="status">
                <WifiOff className="h-4 w-4 shrink-0" />
                <span className="flex-1">{t("library.cachedList")}</span>
                <Button onClick={() => void refetch()} variant="ghost" size="sm" className="shrink-0">
                  <RefreshCw className="h-4 w-4" />
                  {t("library.retry")}
                </Button>
              </div>
            )}
            {isLoading || !layoutReady ? (
              <div className={`grid ${recentGridCols} gap-3 sm:gap-6`}>
                {[...Array(skeletonCount)].map((_, i) => (
                  <div key={i} className="animate-pulse">
                    <div className="aspect-[3/4] bg-muted rounded-lg mb-4" />
                    <div className="h-4 bg-muted rounded w-3/4 mb-2" />
                    <div className="h-3 bg-muted rounded w-1/2" />
                  </div>
                ))}
              </div>
            ) : recentPublications.length > 0 ? (
              recentAsMagazine ? (
                <div className="space-y-6">
                  <PublicationCard
                    key={recentPublications[0].id}
                    id={recentPublications[0].id}
                    title={recentPublications[0].title}
                    author={recentPublications[0].author}
                    description={recentPublications[0].description || undefined}
                    category={recentPublications[0].category as "livre" | "memoire" | "tfc" | "article"}
                    coverImageUrl={recentPublications[0].cover_image_url || undefined}
                    viewsCount={recentPublications[0].views_count}
                    variant="magazine-hero"
                  />
                  {recentPublications.length > 1 && (
                    <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-6">
                      {recentPublications.slice(1).map((pub) => (
                        <PublicationCard
                          key={pub.id}
                          id={pub.id}
                          title={pub.title}
                          author={pub.author}
                          description={pub.description || undefined}
                          category={pub.category as "livre" | "memoire" | "tfc" | "article"}
                          coverImageUrl={pub.cover_image_url || undefined}
                          viewsCount={pub.views_count}
                        />
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <div className={`grid ${recentGridCols} gap-3 sm:gap-6`}>
                  {recentPublications.map((pub) => (
                    <PublicationCard
                      key={pub.id}
                      id={pub.id}
                      title={pub.title}
                      author={pub.author}
                      description={pub.description || undefined}
                      category={pub.category as "livre" | "memoire" | "tfc" | "article"}
                      coverImageUrl={pub.cover_image_url || undefined}
                      viewsCount={pub.views_count}
                    />
                  ))}
                </div>
              )
            ) : isError ? (
              <div className="rounded-lg border border-border bg-card p-6 text-center max-w-xl mx-auto">
                <BookOpen className="h-12 w-12 mx-auto mb-4 text-muted-foreground/50" />
                <p className="font-medium text-foreground mb-1">{t("library.loadError")}</p>
                <p className="text-sm text-muted-foreground mb-4">{t("library.loadErrorDesc")}</p>
                <div className="flex flex-col sm:flex-row gap-3 justify-center">
                  <Button onClick={() => void refetch()} variant="outline">
                    <RefreshCw className="h-4 w-4" />
                    {t("library.retry")}
                  </Button>
                  <Button onClick={() => navigate("/diagnostic-catalogue")}>
                    <BookOpen className="h-4 w-4" />
                    {t("library.openDiagnostic")}
                  </Button>
                </div>
              </div>
            ) : (
              <div className="text-center py-12 text-muted-foreground">
                <BookOpen className="h-12 w-12 mx-auto mb-4 opacity-50" />
                <p>{t("recent.empty")}</p>
              </div>
            )}
          </div>
        </section>
      )}

      {/* CTA Section */}
      {showCTA && (
        <section className="py-16 md:py-24 bg-secondary">
          <div className="container text-center">
            <div className="max-w-2xl mx-auto space-y-6">
              <h2 className="font-serif text-3xl md:text-4xl font-bold text-secondary-foreground">{t("cta.title")}</h2>
              <p className="text-secondary-foreground/80 text-lg leading-relaxed">{t("cta.description")}</p>
              <Link to="/bibliotheque">
                <Button size="lg" className="gap-2 mt-4">
                  {t("cta.button")}
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </Link>
            </div>
          </div>
        </section>
      )}
    </Layout>
  );
}
