import { Sparkles } from "lucide-react";
import { PublicationCard } from "@/components/publications/PublicationCard";
import { useRecommendations, type RecommendationReason } from "@/hooks/useRecommendations";
import { useAuth } from "@/hooks/useAuth";
import { useLanguage, type TranslationKey } from "@/contexts/LanguageContext";

const REASON_KEYS: Record<RecommendationReason, TranslationKey> = {
  gouts: "reco.reason.gouts",
  lecteurs: "reco.reason.lecteurs",
  tendance: "reco.reason.tendance",
  nouveaute: "reco.reason.nouveaute",
  populaire: "reco.reason.populaire",
  reprendre: "reco.reason.reprendre",
};

interface RecommendationsSectionProps {
  /** Nombre d'ouvrages proposés. */
  limit?: number;
  /** « home » : grande section de l'accueil ; « strip » : bandeau compact (bibliothèque). */
  variant?: "home" | "strip";
}

export function RecommendationsSection({ limit = 10, variant = "home" }: RecommendationsSectionProps) {
  const { data: recommendations, isLoading } = useRecommendations(limit);
  const { user } = useAuth();
  const { t } = useLanguage();
  const compact = variant === "strip";

  const title = user ? t("reco.title") : t("reco.titleVisitor");
  const subtitle = user ? t("reco.subtitle") : t("reco.subtitleVisitor");

  const sectionClass = compact
    ? "py-8 bg-background border-b border-border"
    : "py-16 md:py-24 bg-background overflow-hidden";
  const gridClass = compact
    ? "flex gap-3 sm:gap-4 overflow-x-auto pb-2 snap-x snap-mandatory"
    : "grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-5 gap-3 sm:gap-6";
  const itemClass = compact ? "w-36 sm:w-44 shrink-0 snap-start" : "";

  const heading = (
    <div className={compact ? "mb-4" : "mb-8"}>
      <div className="flex items-center gap-3">
        <Sparkles className={compact ? "h-5 w-5 text-primary" : "h-6 w-6 text-primary"} />
        <h2
          className={
            compact
              ? "font-serif text-xl md:text-2xl font-bold text-foreground"
              : "font-serif text-3xl md:text-4xl font-bold text-foreground"
          }
        >
          {title}
        </h2>
      </div>
      <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>
    </div>
  );

  if (isLoading) {
    return (
      <section className={sectionClass}>
        <div className="container">
          {heading}
          <div className={gridClass}>
            {[...Array(compact ? 6 : 5)].map((_, i) => (
              <div key={i} className={`animate-pulse ${itemClass}`}>
                <div className="aspect-[3/4] bg-muted rounded-lg mb-4" />
                <div className="h-4 bg-muted rounded w-3/4 mb-2" />
                <div className="h-3 bg-muted rounded w-1/2" />
              </div>
            ))}
          </div>
        </div>
      </section>
    );
  }

  if (!recommendations || recommendations.length === 0) return null;

  return (
    <section className={sectionClass} aria-label={title}>
      <div className="container">
        {heading}
        <div className={gridClass}>
          {recommendations.map((pub) => (
            <div key={pub.id} className={itemClass}>
              <PublicationCard
                id={pub.id}
                title={pub.title}
                author={pub.author}
                category={pub.category as "livre" | "memoire" | "tfc" | "article"}
                coverImageUrl={pub.cover_image_url || undefined}
                viewsCount={pub.views_count}
                variant={compact ? "compact" : undefined}
              />
              {pub.reason && (
                <p className="mt-1.5 text-xs text-muted-foreground line-clamp-1">
                  {t(REASON_KEYS[pub.reason])}
                </p>
              )}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
