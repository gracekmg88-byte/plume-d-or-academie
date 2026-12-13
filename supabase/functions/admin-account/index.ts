import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { escapeHtml, getAuthUser, isAdmin, unauthorized, forbidden } from "../_shared/auth.ts";

/**
 * Identifiants des administrateurs (Admin › Réglages › Compte). Réservé à un administrateur connecté.
 *
 *  - list_admins                          : comptes ayant le rôle admin (id, e-mail, dernière connexion)
 *  - change_email    { current_password, new_email }
 *  - change_password { current_password, new_password }
 *  - send_reset      { target_user_id? }  : lien de réinitialisation envoyé à l'adresse d'un administrateur
 *
 * Les changements de son propre compte exigent le mot de passe actuel (vérifié ici, côté serveur) ;
 * 5 essais faux en 15 minutes bloquent temporairement. Chaque action est inscrite dans audit_log et
 * un e-mail d'alerte part vers l'adresse (l'ancienne, en cas de changement d'e-mail).
 */

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const SITE_URL = Deno.env.get("SITE_URL") ?? "https://www.kmgbibliotheque.com";
const MIN_PASSWORD = 8;
const MAX_FAILURES = 5;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** Vérifie un mot de passe sans garder de session : connexion puis déconnexion immédiate de cette session seule. */
async function passwordIsValid(email: string, password: string): Promise<boolean> {
  const r = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: ANON_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  if (!r.ok) return false;
  const session = await r.json().catch(() => null);
  if (session?.access_token) {
    await fetch(`${SUPABASE_URL}/auth/v1/logout?scope=local`, {
      method: "POST",
      headers: { apikey: ANON_KEY, Authorization: `Bearer ${session.access_token}` },
    }).catch(() => undefined);
  }
  return true;
}

async function sendMail(to: string, subject: string, lines: string[]) {
  const key = Deno.env.get("RESEND_API_KEY");
  if (!key) return;
  const html = `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.5;color:#1f2937">
    ${lines.map((l) => `<p>${escapeHtml(l)}</p>`).join("")}
    <p style="color:#6b7280;font-size:13px">KMG Bibliothèque — message de sécurité automatique.</p></div>`;
  await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: Deno.env.get("EMAIL_FROM") ?? "KMG Bibliothèque <noreply@kmgbibliotheque.com>",
      to: [to],
      subject,
      html,
      text: lines.join("\n\n"),
    }),
  }).catch(() => undefined);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Méthode non autorisée" }, 405);

  const caller = await getAuthUser(req);
  if (!caller) return unauthorized(corsHeaders);
  if (!(await isAdmin(caller.userId))) return forbidden(corsHeaders, "Réservé aux administrateurs");

  const admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { autoRefreshToken: false, persistSession: false } });
  const body = await req.json().catch(() => ({}));
  const action = String(body?.action ?? "");

  const audit = (act: string, oldValue: string | null, newValue: string | null, recordId = caller.userId) =>
    admin.from("audit_log").insert({
      user_id: caller.userId, action: act, table_name: "auth.users", record_id: recordId,
      old_value: oldValue, new_value: newValue,
    });

  try {
    if (action === "list_admins") {
      const { data: roles, error } = await admin.from("user_roles").select("user_id").eq("role", "admin");
      if (error) throw error;
      const admins = [];
      for (const r of roles ?? []) {
        const { data } = await admin.auth.admin.getUserById(r.user_id);
        if (data?.user) {
          admins.push({
            id: data.user.id,
            email: data.user.email ?? null,
            last_sign_in_at: data.user.last_sign_in_at ?? null,
            providers: (data.user.identities ?? []).map((i) => i.provider),
            is_me: data.user.id === caller.userId,
          });
        }
      }
      return json({ admins });
    }

    // Compte de l'administrateur connecté (adresse à jour, pas celle du jeton).
    const { data: meData, error: meError } = await admin.auth.admin.getUserById(caller.userId);
    if (meError || !meData?.user) return json({ error: "Compte introuvable" }, 404);
    const me = meData.user;
    const currentEmail = me.email ?? "";

    if (action === "send_reset") {
      const targetId = typeof body?.target_user_id === "string" && body.target_user_id ? body.target_user_id : caller.userId;
      if (targetId !== caller.userId && !(await isAdmin(targetId))) return json({ error: "Ce compte n'est pas administrateur." }, 400);
      const { data: t } = await admin.auth.admin.getUserById(targetId);
      const email = t?.user?.email;
      if (!email) return json({ error: "Ce compte n'a pas d'adresse e-mail." }, 400);
      const anon = createClient(SUPABASE_URL, ANON_KEY, { auth: { autoRefreshToken: false, persistSession: false } });
      const { error } = await anon.auth.resetPasswordForEmail(email, { redirectTo: `${SITE_URL}/reset-password` });
      if (error) return json({ error: `Envoi impossible : ${error.message}` }, 502);
      await audit("Admin : lien de réinitialisation du mot de passe envoyé", null, email, targetId);
      return json({ success: true, email });
    }

    if (action !== "change_email" && action !== "change_password") return json({ error: "Action inconnue" }, 400);

    // Trop d'essais faux récents ?
    const since = new Date(Date.now() - 15 * 60 * 1000).toISOString();
    const { count } = await admin.from("audit_log").select("id", { count: "exact", head: true })
      .eq("user_id", caller.userId).eq("action", "Admin : mot de passe actuel incorrect").gte("created_at", since);
    if ((count ?? 0) >= MAX_FAILURES) {
      return json({ error: "Trop d'essais incorrects. Réessayez dans 15 minutes." }, 429);
    }

    const currentPassword = String(body?.current_password ?? "");
    if (!currentPassword) return json({ error: "Indiquez votre mot de passe actuel." }, 400);
    if (!currentEmail || !(await passwordIsValid(currentEmail, currentPassword))) {
      await audit("Admin : mot de passe actuel incorrect", null, action);
      return json({ error: "Mot de passe actuel incorrect." }, 403);
    }

    if (action === "change_email") {
      const newEmail = String(body?.new_email ?? "").trim().toLowerCase();
      if (!EMAIL_RE.test(newEmail)) return json({ error: "Adresse e-mail invalide." }, 400);
      if (newEmail === currentEmail.toLowerCase()) return json({ error: "C'est déjà votre adresse actuelle." }, 400);
      const { error } = await admin.auth.admin.updateUserById(caller.userId, { email: newEmail, email_confirm: true });
      if (error) {
        const taken = /already|registered|exists/i.test(error.message);
        return json({ error: taken ? "Cette adresse est déjà utilisée par un autre compte." : `Changement impossible : ${error.message}` }, taken ? 409 : 400);
      }
      await admin.from("user_profiles").update({ email: newEmail }).eq("user_id", caller.userId);
      await audit("Admin : adresse e-mail modifiée", currentEmail, newEmail);
      await sendMail(currentEmail, "Adresse e-mail de l'administrateur modifiée", [
        "Bonjour,",
        `L'adresse de connexion du compte administrateur de KMG Bibliothèque vient d'être remplacée par : ${newEmail}.`,
        "Si vous n'êtes pas à l'origine de ce changement, contactez immédiatement l'équipe technique.",
      ]);
      await sendMail(newEmail, "Votre nouvelle adresse de connexion administrateur", [
        "Bonjour,",
        "Cette adresse est désormais celle du compte administrateur de KMG Bibliothèque. Utilisez-la pour vous connecter, avec votre mot de passe habituel.",
      ]);
      return json({ success: true, email: newEmail });
    }

    // change_password
    const newPassword = String(body?.new_password ?? "");
    if (newPassword.length < MIN_PASSWORD) return json({ error: `Le nouveau mot de passe doit contenir au moins ${MIN_PASSWORD} caractères.` }, 400);
    if (newPassword === currentPassword) return json({ error: "Le nouveau mot de passe doit être différent de l'actuel." }, 400);
    const { error } = await admin.auth.admin.updateUserById(caller.userId, { password: newPassword });
    if (error) return json({ error: `Changement impossible : ${error.message}` }, 400);
    // Déconnecte les autres appareils (la session en cours reste ouverte).
    const jwt = (req.headers.get("Authorization") ?? "").slice("Bearer ".length).trim();
    await admin.auth.admin.signOut(jwt, "others").catch(() => undefined);
    await audit("Admin : mot de passe modifié", null, null);
    await sendMail(currentEmail, "Mot de passe administrateur modifié", [
      "Bonjour,",
      "Le mot de passe du compte administrateur de KMG Bibliothèque vient d'être modifié. Les autres appareils connectés ont été déconnectés.",
      "Si vous n'êtes pas à l'origine de ce changement, utilisez « Mot de passe oublié » et contactez l'équipe technique.",
    ]);
    return json({ success: true });
  } catch (e) {
    return json({ error: (e as Error).message }, 500);
  }
});
