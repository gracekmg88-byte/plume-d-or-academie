import { useEffect, useRef, useState } from "react";
import { useNavigationType } from "react-router-dom";
import { BookOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { SignupChoices } from "@/components/auth/SignupInvite";
import { useLanguage } from "@/contexts/LanguageContext";
import { isSearchBot } from "@/lib/is-bot";
import { logInvite } from "@/lib/signup-invite";

const SEEN_KEY = "kmg-reading-gate-seen";
function firstTimeThisVisit(): boolean {
  try {
    if (sessionStorage.getItem(SEEN_KEY)) return false;
    sessionStorage.setItem(SEEN_KEY, "1");
  } catch { /* stockage bloqué */ }
  return true;
}

interface Props {
  /** Ouvrage réservé aux abonnés : nombre de pages offertes après la connexion. */
  previewPages?: number | null;
}

/**
 * Lecture réservée aux personnes connectées : remplace le lecteur PDF.
 * - Document touché depuis le site : une fenêtre s'ouvre (une fois par visite).
 * - Arrivée depuis Google ou un lien partagé : seulement l'encadré à la place du lecteur (une
 *   fenêtre par-dessus la page dès l'arrivée est pénalisée par Google).
 */
export function ReadingGate({ previewPages }: Props) {
  const { t } = useLanguage();
  const fromSite = useNavigationType() === "PUSH";
  const [dialogOpen, setDialogOpen] = useState(false);
  const started = useRef(false);

  useEffect(() => {
    if (started.current || isSearchBot()) return;
    let timer = 0;
    const tryOpen = () => {
      // Une autre fenêtre est ouverte (message d'accueil) : on attend qu'elle soit fermée.
      if (document.querySelector('[role="dialog"]')) { timer = window.setTimeout(tryOpen, 600); return; }
      started.current = true;
      if (!firstTimeThisVisit()) return;
      logInvite("reading", "shown");
      if (fromSite) setDialogOpen(true);
    };
    timer = window.setTimeout(tryOpen, 500);
    return () => window.clearTimeout(timer);
  }, [fromSite]);

  const text = previewPages ? t("gate.textPremium", { pages: String(previewPages) }) : t("gate.text");

  return (
    <div className="mt-8 rounded-xl border border-border bg-card p-6 text-center" id="document-viewer">
      <BookOpen className="mx-auto mb-3 h-9 w-9 text-primary" aria-hidden />
      <h2 className="font-serif text-xl font-semibold text-foreground">{t("gate.title")}</h2>
      <p className="mx-auto mb-4 mt-1 max-w-md text-sm text-muted-foreground">{text}</p>
      {/* Un seul bouton Google à la fois : celui de la fenêtre, puis celui de l'encadré. */}
      {!dialogOpen && <div className="mx-auto max-w-sm"><SignupChoices source="reading" withLogin /></div>}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="w-[calc(100%-2rem)] max-w-sm rounded-2xl">
          <DialogHeader>
            <DialogTitle className="font-serif leading-snug">{t("gate.title")}</DialogTitle>
            <DialogDescription>{text}</DialogDescription>
          </DialogHeader>
          <SignupChoices source="reading" withLogin onLeave={() => setDialogOpen(false)} />
          <Button type="button" variant="ghost" className="w-full text-muted-foreground" onClick={() => setDialogOpen(false)}>
            {t("gate.close")}
          </Button>
        </DialogContent>
      </Dialog>
    </div>
  );
}
