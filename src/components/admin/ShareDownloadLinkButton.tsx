// Bouton d'administration : crée un lien de téléchargement À USAGE UNIQUE pour un document
// et l'affiche dans une fenêtre (copier / partager). Le lien expire après le premier
// téléchargement, ou au bout de 7 jours s'il n'est jamais utilisé.
import { useState } from "react";
import { Check, Copy, Link2, Loader2, Share2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { useCreateDownloadLink } from "@/hooks/useDownloadLinks";

interface Props {
  publicationId: string;
  title: string;
  className?: string;
}

export function ShareDownloadLinkButton({ publicationId, title, className }: Props) {
  const create = useCreateDownloadLink();
  const [url, setUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const make = async () => {
    try {
      const u = await create.mutateAsync(publicationId);
      setCopied(false);
      setUrl(u);
      try {
        await navigator.clipboard.writeText(u);
        setCopied(true);
      } catch {
        /* presse-papiers refusé (geste perdu) : bouton « Copier » dans la fenêtre */
      }
    } catch {
      toast.error("Le lien n'a pas pu être créé.");
    }
  };

  const copy = async () => {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      toast.success("Lien copié.");
    } catch {
      toast.error("Copie impossible : sélectionnez le lien et copiez-le.");
    }
  };

  const share = async () => {
    if (!url) return;
    try {
      await navigator.share({ title, text: `Téléchargez « ${title} » (lien valable une seule fois) :`, url });
    } catch {
      /* partage annulé */
    }
  };

  return (
    <>
      <TooltipProvider>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button variant="ghost" size="icon" className={className ?? "text-green-600"} onClick={make} disabled={create.isPending}
              aria-label="Créer un lien de téléchargement à usage unique">
              {create.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Link2 className="h-4 w-4" />}
            </Button>
          </TooltipTrigger>
          <TooltipContent><p>Lien de téléchargement à usage unique</p></TooltipContent>
        </Tooltip>
      </TooltipProvider>

      <Dialog open={!!url} onOpenChange={(o) => !o && setUrl(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Lien de téléchargement à usage unique</DialogTitle>
            <DialogDescription>
              « {title} » — le lien ne fonctionne qu'<strong>une seule fois</strong> : il expire dès le premier
              téléchargement (ou dans 7 jours s'il n'est pas utilisé). Créez un nouveau lien pour chaque personne.
            </DialogDescription>
          </DialogHeader>
          <Input readOnly value={url ?? ""} onFocus={(e) => e.currentTarget.select()} className="font-mono text-xs" />
          <div className="flex flex-wrap gap-2 justify-end">
            {typeof navigator !== "undefined" && "share" in navigator && (
              <Button variant="outline" className="gap-2" onClick={share}><Share2 className="h-4 w-4" />Partager</Button>
            )}
            <Button className="gap-2" onClick={copy}>
              {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              {copied ? "Copié" : "Copier le lien"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
