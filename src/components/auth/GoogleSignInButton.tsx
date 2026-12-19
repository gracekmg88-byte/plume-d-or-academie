import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { GoogleWebSignIn } from "@/components/auth/GoogleWebSignIn";
import { startGoogleRedirect } from "@/lib/google-gsi";
import { GoogleSignInCancelled, isNativeApp, NATIVE_AUTH_ERROR_EVENT, signInWithGoogleNative } from "@/lib/native-auth";

interface Props {
  onError: (message: string) => void;
  /** Connexion déjà en cours ailleurs (retour de Google). */
  busy?: boolean;
}

/**
 * « Continuer avec Google » : fenêtre native dans l'appli, bouton direct de Google sur le site, et
 * ancien bouton (redirection) si le script Google ne se charge pas. Page Connexion et invitations.
 */
export function GoogleSignInButton({ onError, busy }: Props) {
  const [loading, setLoading] = useState(false);
  const [gisUnavailable, setGisUnavailable] = useState(false);
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;

  // Appli Android : erreur éventuelle au retour de la connexion Google (voir native-auth.ts).
  useEffect(() => {
    const onNativeAuthError = () => {
      setLoading(false);
      onErrorRef.current("Erreur de connexion avec Google");
    };
    window.addEventListener(NATIVE_AUTH_ERROR_EVENT, onNativeAuthError);
    return () => window.removeEventListener(NATIVE_AUTH_ERROR_EVENT, onNativeAuthError);
  }, []);

  if (!isNativeApp() && !gisUnavailable) {
    return <GoogleWebSignIn onError={onError} onUnavailable={() => setGisUnavailable(true)} onBusyChange={setLoading} />;
  }

  const handleClick = async () => {
    setLoading(true);
    try {
      // Appli Android : fenêtre Google native du téléphone (repli : onglet sécurisé) — native-auth.ts.
      // Site web (bouton de secours) : Google renvoie directement sur notre site, jamais sur supabase.co.
      await (isNativeApp() ? signInWithGoogleNative() : startGoogleRedirect());
    } catch (e) {
      // Fenêtre Google fermée volontairement : pas de message d'erreur.
      onError(e instanceof GoogleSignInCancelled ? "" : "Erreur de connexion avec Google");
    } finally {
      setLoading(false);
    }
  };

  const waiting = loading || !!busy;
  return (
    <Button type="button" variant="outline" className="w-full gap-2" disabled={waiting} onClick={handleClick}>
      <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden><path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z" fill="#4285F4"/><path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/><path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/><path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/></svg>
      {waiting ? "Connexion..." : "Continuer avec Google"}
    </Button>
  );
}
