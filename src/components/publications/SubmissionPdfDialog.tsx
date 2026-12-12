// Lecture d'un PDF soumis (Espace Auteur, Dépôt de mémoire) DANS la page, avec le lecteur du site.
//
// Avant, « Ouvrir le PDF » ouvrait un nouvel onglet vers le lien signé du stockage privé. Cela
// échouait souvent : fenêtre bloquée par le navigateur (ouverture après une attente réseau),
// appli Android/iPhone (pas de second onglet, pas de lecteur PDF intégré), Chrome sur téléphone
// (le PDF est téléchargé au lieu d'être affiché). Ici le PDF s'affiche partout de la même façon ;
// un lien « Nouvel onglet » reste disponible en secours.
import { useCallback, useEffect, useState } from "react";
import { ExternalLink, Loader2, AlertCircle, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ProtectedPdfViewer } from "@/components/publications/ProtectedPdfViewer";

interface SubmissionPdfDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  /** Fournit un lien de lecture (lien signé du stockage privé, ou adresse publique). */
  getUrl: () => Promise<string>;
}

export function SubmissionPdfDialog({ open, onOpenChange, title, getUrl }: SubmissionPdfDialogProps) {
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!open) { setUrl(null); setError(null); return; }
    let alive = true;
    setUrl(null); setError(null);
    getUrl()
      .then((u) => { if (alive) setUrl(u); })
      .catch((e) => { if (alive) setError(e instanceof Error && e.message ? e.message : "Lien indisponible"); });
    return () => { alive = false; };
    // getUrl change à chaque rendu du parent : on ne relance que sur ouverture ou nouvel essai.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, attempt]);

  // Lien expiré ou réseau coupé pendant la lecture : on redemande un lien.
  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-5xl w-[calc(100vw-1rem)] max-h-[96dvh] overflow-y-auto p-3 sm:p-6">
        <DialogHeader>
          <DialogTitle className="font-serif text-lg pr-6 break-words">{title}</DialogTitle>
          <DialogDescription asChild>
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <span>Fichier PDF soumis (espace privé)</span>
              {url && (
                <a href={url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 underline">
                  <ExternalLink className="h-3 w-3" /> Nouvel onglet
                </a>
              )}
            </div>
          </DialogDescription>
        </DialogHeader>

        {error ? (
          <div className="flex flex-col items-center gap-3 py-10 text-center text-sm">
            <AlertCircle className="h-8 w-8 text-destructive" />
            <p>Impossible d'obtenir le fichier : {error}</p>
            <Button variant="outline" size="sm" className="gap-1.5" onClick={retry}>
              <RefreshCw className="h-4 w-4" /> Réessayer
            </Button>
          </div>
        ) : !url ? (
          <div className="flex items-center justify-center gap-2 py-16 text-muted-foreground text-sm" role="status">
            <Loader2 className="h-5 w-5 animate-spin" /> Préparation du PDF…
          </div>
        ) : (
          <ProtectedPdfViewer key={url} fileUrl={url} title={title} initialPage={1} onSourceError={retry} />
        )}
      </DialogContent>
    </Dialog>
  );
}
