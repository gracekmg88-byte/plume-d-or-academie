import { Heart } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { useFavoriteIds, useToggleFavorite } from "@/hooks/useFavorites";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { useLanguage } from "@/contexts/LanguageContext";
import { openSignupInvite } from "@/lib/signup-invite";

interface FavoriteButtonProps {
  publicationId: string;
  className?: string;
  size?: "sm" | "icon";
}

export function FavoriteButton({ publicationId, className, size = "icon" }: FavoriteButtonProps) {
  const { user } = useAuth();
  const { t } = useLanguage();
  const { favoriteIds } = useFavoriteIds();
  const toggleFavorite = useToggleFavorite();

  const isFavorited = favoriteIds.includes(publicationId);

  const handleClick = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    // Visiteur : le bouton reste visible et explique à quoi sert un compte.
    if (!user) {
      openSignupInvite({ source: "favorite", publicationId });
      return;
    }
    toggleFavorite.mutate(
      { publicationId, isFavorited },
      {
        onSuccess: () => {
          toast.success(isFavorited ? "Retiré des favoris" : "Ajouté aux favoris");
        },
      }
    );
  };

  return (
    <Button
      variant="ghost"
      size={size}
      className={cn(
        "transition-all",
        isFavorited
          ? "text-red-500 hover:text-red-600 hover:bg-red-500/10"
          : "text-muted-foreground hover:text-red-500 hover:bg-red-500/10",
        className
      )}
      onClick={handleClick}
      aria-label={t(isFavorited ? "favorite.remove" : "favorite.add")}
      aria-pressed={isFavorited}
      disabled={toggleFavorite.isPending}
    >
      <Heart
        className={cn("h-4 w-4", isFavorited && "fill-current")}
      />
    </Button>
  );
}
