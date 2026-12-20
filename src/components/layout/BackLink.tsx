import type { ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { cn } from "@/lib/utils";
import { previousPath } from "@/lib/nav-history";

interface Props {
  to: string;
  children: ReactNode;
  className?: string;
  /** « Retour » sans destination annoncée : revient à la page précédente, quelle qu'elle soit. */
  anyPrevious?: boolean;
}

/** Lien « Retour » : si la page précédente est la bonne, on y revient à l'endroit exact quitté. */
export function BackLink({ to, children, className, anyPrevious }: Props) {
  const navigate = useNavigate();
  return (
    <Link
      to={to}
      state={{ restoreScroll: true }}
      className={cn("inline-flex items-center gap-2 text-muted-foreground hover:text-foreground transition-colors", className)}
      onClick={(e) => {
        if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        const prev = previousPath();
        if (!prev || (!anyPrevious && prev.split(/[?#]/)[0] !== to.split(/[?#]/)[0])) return;
        e.preventDefault();
        navigate(-1);
      }}
    >
      <ArrowLeft className="h-4 w-4" />
      {children}
    </Link>
  );
}
