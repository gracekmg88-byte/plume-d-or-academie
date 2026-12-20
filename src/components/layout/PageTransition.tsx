import { ReactNode } from "react";
import { useLocation } from "react-router-dom";

/**
 * Contenu d'une page. Aucune animation à l'arrivée : la page suivante remplace directement la
 * précédente (un fondu partant de 0 montrait un écran blanc entre deux pages).
 * Seul le chemin compte : un changement de paramètres (?q=, ?page=…) ne recrée pas la page.
 */
export function PageTransition({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  return (
    <div key={pathname} className="page-transition-root">
      {children}
    </div>
  );
}
