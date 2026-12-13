import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Eye, EyeOff, KeyRound, Loader2, Lock, Mail, Send, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { format } from "date-fns";
import { fr } from "date-fns/locale";

interface AdminAccount {
  id: string;
  email: string | null;
  last_sign_in_at: string | null;
  providers: string[];
  is_me: boolean;
}

/** Appelle la fonction serveur admin-account et renvoie un message d'erreur lisible. */
async function callAdminAccount<T = Record<string, unknown>>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke("admin-account", { body });
  if (error) {
    let message = error.message;
    try {
      const ctx = (error as { context?: Response }).context;
      const parsed = ctx ? await ctx.json() : null;
      if (parsed?.error) message = parsed.error;
    } catch {
      // réponse illisible : message générique
    }
    throw new Error(message);
  }
  if ((data as { error?: string })?.error) throw new Error((data as { error: string }).error);
  return data as T;
}

/**
 * Chrome remplit tout seul les champs « nouvelle adresse » / « nouveau mot de passe » avec les
 * identifiants enregistrés : ces champs restent en lecture seule jusqu'au premier clic.
 */
function useNoAutofill() {
  const [locked, setLocked] = useState(true);
  return { readOnly: locked, onFocus: () => setLocked(false), onPointerDown: () => setLocked(false) };
}

function PasswordInput(props: { id: string; value: string; onChange: (v: string) => void; autoComplete: string; placeholder?: string; noAutofill?: boolean }) {
  const [show, setShow] = useState(false);
  const guard = useNoAutofill();
  return (
    <div className="relative">
      <Input
        id={props.id}
        type={show ? "text" : "password"}
        value={props.value}
        onChange={(e) => props.onChange(e.target.value)}
        autoComplete={props.autoComplete}
        placeholder={props.placeholder ?? "••••••••"}
        required
        {...(props.noAutofill ? guard : {})}
      />
      <Button type="button" variant="ghost" size="icon" className="absolute right-0 top-0 h-full px-3"
        onClick={() => setShow((s) => !s)} aria-label={show ? "Masquer" : "Afficher"}>
        {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </Button>
    </div>
  );
}

/**
 * Identifiants administrateur : changer l'e-mail, changer le mot de passe (l'actuel est vérifié
 * par le serveur), envoyer un lien de réinitialisation. Visible seulement dans l'administration.
 */
export function AdminCredentialsCard() {
  const { user } = useAuth();
  const newEmailGuard = useNoAutofill();
  const confirmEmailGuard = useNoAutofill();
  const admins = useQuery({
    queryKey: ["admin-accounts"],
    queryFn: async () => (await callAdminAccount<{ admins: AdminAccount[] }>({ action: "list_admins" })).admins,
    staleTime: 60_000,
  });

  // --- e-mail
  const [newEmail, setNewEmail] = useState("");
  const [confirmEmail, setConfirmEmail] = useState("");
  const [emailPassword, setEmailPassword] = useState("");
  const [emailBusy, setEmailBusy] = useState(false);

  const handleEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    const target = newEmail.trim().toLowerCase();
    if (target !== confirmEmail.trim().toLowerCase()) { toast.error("Les deux adresses ne correspondent pas."); return; }
    setEmailBusy(true);
    try {
      await callAdminAccount({ action: "change_email", new_email: target, current_password: emailPassword });
      await supabase.auth.refreshSession(); // la session affiche aussitôt la nouvelle adresse
      toast.success(`Adresse modifiée : connectez-vous désormais avec ${target}. Un message d'alerte a été envoyé à l'ancienne adresse.`, { duration: 10000 });
      setNewEmail(""); setConfirmEmail(""); setEmailPassword("");
      admins.refetch();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Changement impossible");
    } finally {
      setEmailBusy(false);
    }
  };

  // --- mot de passe
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [pwdBusy, setPwdBusy] = useState(false);

  const handlePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword !== confirmPassword) { toast.error("Les deux nouveaux mots de passe ne correspondent pas."); return; }
    if (newPassword.length < 8) { toast.error("Le nouveau mot de passe doit contenir au moins 8 caractères."); return; }
    setPwdBusy(true);
    try {
      await callAdminAccount({ action: "change_password", current_password: currentPassword, new_password: newPassword });
      toast.success("Mot de passe modifié. Les autres appareils connectés à ce compte ont été déconnectés.", { duration: 8000 });
      setCurrentPassword(""); setNewPassword(""); setConfirmPassword("");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Changement impossible");
    } finally {
      setPwdBusy(false);
    }
  };

  // --- lien de réinitialisation
  const [resetFor, setResetFor] = useState<string | null>(null);
  const handleReset = async (a: AdminAccount) => {
    setResetFor(a.id);
    try {
      const r = await callAdminAccount<{ email: string }>({ action: "send_reset", target_user_id: a.id });
      toast.success(`Lien de réinitialisation envoyé à ${r.email}. Il est valable une heure (pensez aux courriers indésirables).`, { duration: 10000 });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Envoi impossible");
    } finally {
      setResetFor(null);
    }
  };

  return (
    <div className="bg-card rounded-xl border border-border p-6 space-y-8">
      <div className="flex items-center gap-3">
        <ShieldCheck className="h-5 w-5 text-primary" />
        <div>
          <h2 className="font-semibold text-foreground">Identifiants administrateur</h2>
          <p className="text-sm text-muted-foreground">Adresse actuelle : <strong>{user?.email}</strong></p>
        </div>
      </div>

      {/* Changer l'e-mail */}
      <form onSubmit={handleEmail} className="space-y-3">
        <h3 className="flex items-center gap-2 font-medium"><Mail className="h-4 w-4 text-primary" /> Changer l'adresse e-mail</h3>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="adm-new-email">Nouvelle adresse</Label>
            <Input id="adm-new-email" name="kmg-admin-new-email" type="email" value={newEmail} onChange={(e) => setNewEmail(e.target.value)} autoComplete="off" required {...newEmailGuard} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="adm-confirm-email">Confirmer la nouvelle adresse</Label>
            <Input id="adm-confirm-email" name="kmg-admin-confirm-email" type="email" value={confirmEmail} onChange={(e) => setConfirmEmail(e.target.value)} autoComplete="off" required {...confirmEmailGuard} />
          </div>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="adm-email-pwd">Mot de passe actuel</Label>
          <PasswordInput id="adm-email-pwd" value={emailPassword} onChange={setEmailPassword} autoComplete="current-password" />
        </div>
        <p className="text-xs text-muted-foreground">
          Le changement est immédiat. Un message d'alerte part vers l'ancienne adresse. La connexion avec Google, si elle est utilisée, reste possible.
        </p>
        <Button type="submit" disabled={emailBusy} className="gap-2">
          {emailBusy && <Loader2 className="h-4 w-4 animate-spin" />} Changer l'adresse
        </Button>
      </form>

      {/* Changer le mot de passe */}
      <form onSubmit={handlePassword} className="space-y-3 border-t pt-6">
        <h3 className="flex items-center gap-2 font-medium"><Lock className="h-4 w-4 text-primary" /> Changer le mot de passe</h3>
        <div className="space-y-1.5">
          <Label htmlFor="adm-cur-pwd">Mot de passe actuel</Label>
          <PasswordInput id="adm-cur-pwd" value={currentPassword} onChange={setCurrentPassword} autoComplete="current-password" />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="adm-new-pwd">Nouveau mot de passe (8 caractères au moins)</Label>
            <PasswordInput id="adm-new-pwd" value={newPassword} onChange={setNewPassword} autoComplete="new-password" noAutofill />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="adm-confirm-pwd">Confirmer le nouveau mot de passe</Label>
            <PasswordInput id="adm-confirm-pwd" value={confirmPassword} onChange={setConfirmPassword} autoComplete="new-password" noAutofill />
          </div>
        </div>
        <Button type="submit" disabled={pwdBusy} className="gap-2">
          {pwdBusy && <Loader2 className="h-4 w-4 animate-spin" />} Mettre à jour le mot de passe
        </Button>
      </form>

      {/* Réinitialiser */}
      <div className="space-y-3 border-t pt-6">
        <h3 className="flex items-center gap-2 font-medium"><KeyRound className="h-4 w-4 text-primary" /> Réinitialiser un mot de passe</h3>
        <p className="text-sm text-muted-foreground">
          Envoie un lien sécurisé à l'adresse de l'administrateur, pour choisir un nouveau mot de passe sans connaître l'ancien.
        </p>
        {admins.isLoading ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Chargement des comptes…</p>
        ) : admins.isError ? (
          <p className="text-sm text-destructive">Liste des administrateurs indisponible : {(admins.error as Error).message}</p>
        ) : (
          <ul className="divide-y rounded-lg border">
            {(admins.data ?? []).map((a) => (
              <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 p-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{a.email ?? "(sans adresse)"} {a.is_me && <span className="text-xs text-muted-foreground">— vous</span>}</p>
                  <p className="text-xs text-muted-foreground">
                    {a.last_sign_in_at ? `Dernière connexion : ${format(new Date(a.last_sign_in_at), "d MMM yyyy 'à' HH:mm", { locale: fr })}` : "Jamais connecté"}
                    {a.providers.length > 0 && ` · ${a.providers.map((p) => (p === "email" ? "e-mail" : p === "google" ? "Google" : p)).join(", ")}`}
                  </p>
                </div>
                <Button type="button" size="sm" variant="outline" className="gap-2" disabled={!a.email || resetFor !== null} onClick={() => handleReset(a)}>
                  {resetFor === a.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                  Envoyer le lien
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
