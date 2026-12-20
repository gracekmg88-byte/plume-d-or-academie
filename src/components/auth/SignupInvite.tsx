import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { GoogleSignInButton } from "@/components/auth/GoogleSignInButton";
import { useAuth } from "@/hooks/useAuth";
import { useLanguage } from "@/contexts/LanguageContext";
import { supabase } from "@/integrations/supabase/client";
import {
  finishSignup, logInvite, OPEN_INVITE_EVENT, startSignup, type InviteSource,
} from "@/lib/signup-invite";

/** Google en premier (une seule touche), puis e-mail. */
export function SignupChoices({ source, page, onLeave, withLogin }: {
  source: InviteSource; page?: number; onLeave?: () => void;
  /** Ajoute « J'ai déjà un compte ». */
  withLogin?: boolean;
}) {
  const { t } = useLanguage();
  const navigate = useNavigate();
  const [error, setError] = useState("");
  const counted = useRef(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const googleStarted = () => {
    if (counted.current) return;
    counted.current = true;
    startSignup(source, "google", page);
  };
  const googleStartedRef = useRef(googleStarted);
  googleStartedRef.current = googleStarted;

  // Sur le site, le bouton appartient à Google (cadre externe) : le clic se voit à la prise de focus du cadre.
  useEffect(() => {
    const onBlur = () => {
      const el = document.activeElement;
      if (el?.tagName === "IFRAME" && boxRef.current?.contains(el)) googleStartedRef.current();
    };
    window.addEventListener("blur", onBlur);
    return () => window.removeEventListener("blur", onBlur);
  }, []);

  const goToAuth = (to: string) => {
    startSignup(source, "email", page);
    onLeave?.();
    navigate(to);
  };

  return (
    <div className="space-y-2">
      {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
      <div ref={boxRef} onClickCapture={googleStarted}>
        <GoogleSignInButton onError={(m) => { counted.current = false; setError(m); }} />
      </div>
      <Button
        type="button"
        variant={withLogin ? "outline" : "ghost"}
        className="w-full"
        onClick={() => goToAuth("/auth?mode=inscription")}
      >
        {t("invite.email")}
      </Button>
      {withLogin && (
        <Button type="button" variant="link" className="w-full" onClick={() => goToAuth("/auth")}>
          {t("gate.login")}
        </Button>
      )}
    </div>
  );
}

type Request = { source: "favorite" | "note"; publicationId?: string; page?: number };

/** Fenêtre unique de l'appli (« Favori », « Notes ») et suite de l'inscription. Montée une fois dans App. */
export function SignupInviteHost() {
  const { user } = useAuth();
  const { t } = useLanguage();
  const qc = useQueryClient();
  const [request, setRequest] = useState<Request | null>(null);
  const userId = user?.id;

  useEffect(() => {
    const onOpen = async (e: Event) => {
      const detail = (e as CustomEvent<Request>).detail;
      // En plein écran, une fenêtre de la page serait cachée derrière le lecteur.
      if (document.fullscreenElement) await document.exitFullscreen?.().catch(() => undefined);
      logInvite(detail.source, "shown");
      setRequest(detail);
    };
    window.addEventListener(OPEN_INVITE_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_INVITE_EVENT, onOpen);
  }, []);

  // Connexion réussie : résultat compté, et le livre choisi rejoint les favoris.
  useEffect(() => {
    if (!user) return;
    const outcome = finishSignup(user);
    if (outcome) toast.success(t(outcome === "created" ? "invite.welcome" : "invite.back"));
    const pending = request;
    setRequest(null);
    if (pending?.source === "favorite" && pending.publicationId) {
      void supabase.from("favorites").insert({ user_id: user.id, publication_id: pending.publicationId }).then(() => {
        void qc.invalidateQueries({ queryKey: ["favorites"] });
        void qc.invalidateQueries({ queryKey: ["favorite-ids"] });
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  const close = () => {
    if (request) logInvite(request.source, "later");
    setRequest(null);
  };

  return (
    <Dialog open={!!request && !user} onOpenChange={(o) => !o && close()}>
      <DialogContent className="w-[calc(100%-2rem)] max-w-sm rounded-2xl">
        <DialogHeader>
          <DialogTitle className="font-serif leading-snug">{t(request?.source === "note" ? "invite.noteTitle" : "invite.favoriteTitle")}</DialogTitle>
          <DialogDescription>{t(request?.source === "note" ? "invite.noteText" : "invite.favoriteText")}</DialogDescription>
        </DialogHeader>
        {request && <SignupChoices source={request.source} page={request.page} onLeave={() => setRequest(null)} />}
        <Button type="button" variant="ghost" className="w-full text-muted-foreground" onClick={close}>{t("invite.later")}</Button>
      </DialogContent>
    </Dialog>
  );
}
