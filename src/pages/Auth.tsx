import { useState, useEffect, useRef } from "react";
import { useNavigate, Link } from "react-router-dom";
import { GoogleSignInButton } from "@/components/auth/GoogleSignInButton";
import { completeGoogleRedirect } from "@/lib/google-gsi";
import { takeReturn } from "@/lib/signup-invite";
import { Feather, Mail, Lock, User, AlertCircle, Eye, EyeOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { z } from "zod";
import { SEO } from "@/components/seo/SEO";
import { authLinkBaseUrl, isNativeApp } from "@/lib/native-auth";

const loginSchema = z.object({
  email: z.string().trim().email("Adresse email invalide"),
  password: z.string().min(6, "Le mot de passe doit contenir au moins 6 caractères"),
});

const signupSchema = z.object({
  fullName: z.string().trim().min(2, "Le nom doit contenir au moins 2 caractères").max(100),
  email: z.string().trim().email("Adresse email invalide"),
  password: z.string().min(6, "Le mot de passe doit contenir au moins 6 caractères"),
  confirmPassword: z.string(),
}).refine((data) => data.password === data.confirmPassword, {
  message: "Les mots de passe ne correspondent pas",
  path: ["confirmPassword"],
});

export default function Auth() {
  // « ?mode=inscription » : arrivée depuis l'invitation à créer un compte.
  const [activeTab, setActiveTab] = useState<"login" | "signup">(
    () => new URLSearchParams(window.location.search).get("mode") === "inscription" ? "signup" : "login",
  );
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [resetLoading, setResetLoading] = useState(false);
  const { user } = useAuth();
  const navigate = useNavigate();

  // Après la connexion : retour à la page quittée, au même endroit ; sinon le profil. Une seule fois.
  const leftRef = useRef(false);
  useEffect(() => {
    if (!user || leftRef.current) return;
    leftRef.current = true;
    const ret = takeReturn();
    if (ret?.back) navigate(-1);
    else navigate(ret?.path ?? "/profil", { replace: true, state: ret ? { restoreScroll: true } : null });
  }, [user, navigate]);

  // Site : retour de Google après le bouton de secours (jeton dans l'adresse, voir google-gsi.ts).
  useEffect(() => {
    if (isNativeApp()) return;
    let active = true;
    setGoogleLoading(true);
    void completeGoogleRedirect().then((msg) => {
      if (!active) return;
      setGoogleLoading(false);
      if (msg) setError(msg);
    });
    return () => { active = false; };
  }, []);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setIsLoading(true);

    try {
      const validated = loginSchema.parse({ email, password });

      const { error } = await supabase.auth.signInWithPassword({
        email: validated.email,
        password: validated.password,
      });

      if (error) throw error;
      // La suite (retour au livre ou profil) est faite plus haut, dès que la session est connue.
    } catch (err: any) {
      if (err instanceof z.ZodError) {
        setError(err.errors[0].message);
      } else if (err.message?.includes("Invalid login credentials")) {
        setError("Email ou mot de passe incorrect");
      } else {
        setError(err.message || "Erreur de connexion");
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSuccess("");
    setIsLoading(true);

    try {
      const validated = signupSchema.parse({
        fullName,
        email,
        password,
        confirmPassword,
      });

      const { error } = await supabase.auth.signUp({
        email: validated.email,
        password: validated.password,
        options: {
          emailRedirectTo: `${authLinkBaseUrl()}/`,
          data: {
            full_name: validated.fullName,
          },
        },
      });

      if (error) {
        if (error.message?.includes("already registered")) {
          throw new Error("Cet email est déjà utilisé. Veuillez vous connecter.");
        }
        throw error;
      }

      setSuccess("Compte créé avec succès ! Vous pouvez maintenant vous connecter.");
      setActiveTab("login");
      setPassword("");
      setConfirmPassword("");
      setFullName("");
    } catch (err: any) {
      if (err instanceof z.ZodError) {
        setError(err.errors[0].message);
      } else {
        setError(err.message || "Erreur lors de l'inscription");
      }
    } finally {
      setIsLoading(false);
    }
  };

  const googleButton = <GoogleSignInButton onError={setError} busy={googleLoading} />;

  return (
    <div className="min-h-screen flex items-center justify-center bg-parchment p-4">
      <SEO
        title="Connexion / Inscription — KMG Bibliothèque"
        description="Connectez-vous ou créez un compte gratuit pour accéder à la bibliothèque académique KMG Bibliothèque : de nombreux documents gratuits et des ouvrages Premium."
        path="/auth"
        noindex
      />
      <div className="w-full max-w-md">
        {/* Logo */}
        <div className="text-center mb-8">
          <Link to="/" className="inline-flex flex-col items-center">
            <div className="inline-flex items-center justify-center h-16 w-16 rounded-full bg-primary text-primary-foreground mb-4">
              <Feather className="h-8 w-8" />
            </div>
            <h1 className="font-serif text-2xl font-bold text-foreground">
              KMG Bibliothèque
            </h1>
            <p className="text-muted-foreground text-sm mt-1">
              Bibliothèque Académique Numérique
            </p>
          </Link>
        </div>

        {/* Auth Card */}
        <div className="bg-card rounded-2xl border border-border p-6 md:p-8 shadow-elegant">
          <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as "login" | "signup")}>
            <TabsList className="grid w-full grid-cols-2 mb-6">
              <TabsTrigger value="login">Connexion</TabsTrigger>
              <TabsTrigger value="signup">Inscription</TabsTrigger>
            </TabsList>

            {error && (
              <Alert variant="destructive" className="mb-6">
                <AlertCircle className="h-4 w-4" />
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}

            {success && (
              <Alert className="mb-6 border-primary/50 bg-primary/10">
                <AlertDescription className="text-primary">{success}</AlertDescription>
              </Alert>
            )}

            <TabsContent value="login">
              <form onSubmit={handleLogin} className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="login-email">Email</Label>
                  <div className="relative">
                    <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input
                      id="login-email"
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="votre@email.com"
                      className="pl-10"
                      required
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="login-password">Mot de passe</Label>
                  <div className="relative">
                    <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input
                      id="login-password"
                      type={showPassword ? "text" : "password"}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="pl-10 pr-10"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={resetLoading}
                    onClick={async () => {
                      setError("");
                      setSuccess("");
                      if (!email.trim()) {
                        setError("Veuillez entrer votre email pour réinitialiser le mot de passe");
                        return;
                      }
                      setResetLoading(true);
                      try {
                        const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
                          redirectTo: `${authLinkBaseUrl()}/reset-password`,
                        });
                        if (error) throw error;
                        setSuccess("Un email de réinitialisation a été envoyé à votre adresse.");
                      } catch (err: any) {
                        setError(err.message || "Erreur lors de l'envoi");
                      } finally {
                        setResetLoading(false);
                      }
                    }}
                    className="text-xs text-primary hover:underline"
                  >
                    {resetLoading ? "Envoi..." : "Mot de passe oublié ?"}
                  </button>
                </div>

                <Button type="submit" className="w-full" disabled={isLoading}>
                  {isLoading ? "Connexion en cours..." : "Se connecter"}
                </Button>

                <div className="relative my-4">
                  <div className="absolute inset-0 flex items-center"><span className="w-full border-t border-border" /></div>
                  <div className="relative flex justify-center text-xs uppercase"><span className="bg-card px-2 text-muted-foreground">ou</span></div>
                </div>

                {googleButton}
              </form>
            </TabsContent>

            <TabsContent value="signup">
              <form onSubmit={handleSignup} className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="signup-name">Nom complet</Label>
                  <div className="relative">
                    <User className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input
                      id="signup-name"
                      type="text"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Votre nom"
                      className="pl-10"
                      required
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="signup-email">Email</Label>
                  <div className="relative">
                    <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input
                      id="signup-email"
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="votre@email.com"
                      className="pl-10"
                      required
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="signup-password">Mot de passe</Label>
                  <div className="relative">
                    <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input
                      id="signup-password"
                      type={showPassword ? "text" : "password"}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="pl-10 pr-10"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="signup-confirm">Confirmer le mot de passe</Label>
                  <div className="relative">
                    <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input
                      id="signup-confirm"
                      type="password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="••••••••"
                      className="pl-10"
                      required
                    />
                  </div>
                </div>

                <Button type="submit" className="w-full" disabled={isLoading}>
                  {isLoading ? "Inscription en cours..." : "S'inscrire"}
                </Button>

                <div className="relative my-4">
                  <div className="absolute inset-0 flex items-center"><span className="w-full border-t border-border" /></div>
                  <div className="relative flex justify-center text-xs uppercase"><span className="bg-card px-2 text-muted-foreground">ou</span></div>
                </div>

                {googleButton}
              </form>
            </TabsContent>
          </Tabs>

          <p className="text-center text-sm text-muted-foreground mt-6">
            L'inscription est <span className="font-semibold">gratuite</span> et donne accès à de nombreux documents.
            Certains ouvrages sont réservés aux abonnés Premium.
          </p>
        </div>

        {/* Back link */}
        <div className="text-center mt-6">
          <Link to="/" className="text-muted-foreground hover:text-primary text-sm transition-colors">
            ← Retour au site
          </Link>
        </div>
      </div>
    </div>
  );
}
