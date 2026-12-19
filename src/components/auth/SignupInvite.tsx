import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { BookmarkCheck, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { GoogleSignInButton } from "@/components/auth/GoogleSignInButton";
import { useAuth } from "@/hooks/useAuth";
import { useLanguage } from "@/contexts/LanguageContext";
import { supabase } from "@/integrations/supabase/client";
import { isSearchBot } from "@/lib/is-bot";
import {
  finishSignup, logInvite, OPEN_INVITE_EVENT, readingInviteAllowed, snoozeReadingInvite, startSignup, type InviteSource,
} from "@/lib/signup-invite";

/** Google en premier (une seule touche), puis e-mail. */
function SignupChoices({ source, page, onLeave }: { source: InviteSource; page?: number; onLeave: () => void }) {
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

  return (
    <div className="space-y-2">
      {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
      <div ref={boxRef} onClickCapture={googleStarted}>
        <GoogleSignInButton onError={(m) => { counted.current = false; setError(m); }} />
      </div>
      <Button
        type="button"
        variant="ghost"
        className="w-full"
        onClick={() => {
          startSignup(source, "email", page);
          onLeave();
          navigate("/auth?mode=inscription");
        }}
      >
        {t("invite.email")}
      </Button>
    </div>
  );
}

const READ_PAGES = 4;
const READ_MS = 40_000;

/** Petit message pendant la lecture : après quelques pages, jamais bloquant. */
export function ReadingSignupInvite({ page }: { page: number }) {
  const { user, authReady } = useAuth();
  const { t } = useLanguage();
  const [bot] = useState(() => isSearchBot());
  const [open, setOpen] = useState(false);
  const pages = useRef(new Set<number>());
  const startedAt = useRef(0);
  const done = useRef(false);
  const [fullscreenEl, setFullscreenEl] = useState<Element | null>(() => document.fullscreenElement ?? null);
  const eligible = authReady && !user && !bot;

  useEffect(() => {
    const onChange = () => setFullscreenEl(document.fullscreenElement);
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  useEffect(() => {
    if (!eligible || page <= 0 || done.current) return;
    if (!startedAt.current) startedAt.current = Date.now();
    pages.current.add(page);
    if (pages.current.size < READ_PAGES) return;
    const timer = window.setTimeout(() => {
      // Autre fenêtre ouverte, ou page en arrière-plan : on attendra la page suivante.
      if (done.current || document.visibilityState !== "visible" || document.querySelector('[role="dialog"]')) return;
      done.current = true;
      if (!readingInviteAllowed()) return;
      logInvite("reading", "shown");
      setOpen(true);
    }, Math.max(0, READ_MS - (Date.now() - startedAt.current)));
    return () => window.clearTimeout(timer);
  }, [page, eligible]);

  if (!open || user) return null;

  return createPortal(
    <section
      role="region"
      aria-label={t("invite.readingTitle")}
      className="fixed inset-x-0 bottom-0 z-[110] p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] animate-in slide-in-from-bottom-4 fade-in duration-300 pointer-events-none"
    >
      <div className="pointer-events-auto mx-auto max-w-md rounded-2xl border border-border bg-card shadow-2xl p-4">
        <div className="mb-3 flex items-start gap-3">
          <BookmarkCheck className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden />
          <div className="min-w-0 flex-1">
            <p className="font-serif font-semibold text-foreground">{t("invite.readingTitle")}</p>
            <p className="text-sm text-muted-foreground">{t("invite.readingText")}</p>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="-mr-2 -mt-1 h-8 shrink-0 gap-1 px-2"
            onClick={() => {
              snoozeReadingInvite();
              logInvite("reading", "later");
              setOpen(false);
            }}
          >
            <X className="h-4 w-4" aria-hidden />
            {t("invite.later")}
          </Button>
        </div>
        <SignupChoices source="reading" page={page} onLeave={() => setOpen(false)} />
      </div>
    </section>,
    fullscreenEl ?? document.body,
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
