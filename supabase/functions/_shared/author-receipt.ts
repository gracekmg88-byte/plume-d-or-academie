// E-mail « bonne réception » envoyé à l'auteur quand il soumet un ouvrage depuis l'Espace Auteur.
// Module sans dépendance (testé aussi par vitest : src/test/author-receipt.test.ts).

export interface ReceiptInput {
  /** Nom affiché de l'auteur (nom de plume), facultatif. */
  name: string | null;
  title: string;
  reference: string;
  /** 1 = première soumission ; plus = nouvelle version après corrections. */
  version: number;
  siteUrl: string;
}

export function escHtml(input: unknown): string {
  return String(input ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Retire les retours à la ligne (un objet d'e-mail tient sur une ligne). */
function oneLine(s: string) {
  return s.replace(/[\r\n]+/g, " ").trim();
}

export function buildReceiptEmail(i: ReceiptInput): { subject: string; html: string; text: string } {
  const site = i.siteUrl.replace(/\/+$/, "");
  const title = oneLine(i.title);
  const resubmitted = i.version > 1;
  const subject = resubmitted
    ? `Nouvelle version bien reçue : « ${title} » (${i.reference})`
    : `Nous avons bien reçu votre ouvrage « ${title} » (${i.reference})`;
  const hello = `Bonjour${i.name ? " " + oneLine(i.name) : ""},`;
  const intro = resubmitted
    ? `Nous avons bien reçu la version ${i.version} de votre ouvrage « ${title} », corrigée à la suite de nos remarques.`
    : `Nous avons bien reçu votre ouvrage « ${title} ». Merci de votre confiance.`;
  const review =
    "Notre équipe est en train de le vérifier (contenu, mise en page, couverture et respect du contrat). " +
    "Vous recevrez une notification dès que la vérification sera terminée : publication, ou demande de corrections si quelque chose doit être revu.";
  const follow = "Vous pouvez suivre l'avancement à tout moment dans votre Espace Auteur.";
  const link = `${site}/espace-auteur`;

  const html = `<!doctype html><html lang="fr"><body style="margin:0;background:#f6f3ea;font-family:Georgia,'Times New Roman',serif;color:#1f2937">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
  <table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid #e5dcc3;border-radius:12px">
  <tr><td style="background:#0f172a;border-radius:12px 12px 0 0;padding:20px 28px;color:#e8c46a;font-size:20px;letter-spacing:1px">KMG BIBLIOTHÈQUE</td></tr>
  <tr><td style="padding:28px">
    <p style="margin:0 0 12px">${escHtml(hello)}</p>
    <h1 style="font-size:20px;margin:0 0 12px;color:#0f172a">${resubmitted ? "Nouvelle version bien reçue" : "Ouvrage bien reçu"}</h1>
    <p style="margin:0 0 12px;line-height:1.6">${escHtml(intro)}</p>
    <table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 16px;background:#fdf8f3;border-left:4px solid #b8913f;width:100%"><tr><td style="padding:12px 16px;font-family:Arial,sans-serif;font-size:14px;line-height:1.6">
      <strong>Titre :</strong> ${escHtml(title)}<br>
      <strong>Numéro de référence :</strong> ${escHtml(i.reference)}<br>
      <strong>Version :</strong> ${i.version}<br>
      <strong>Statut :</strong> en cours de vérification
    </td></tr></table>
    <p style="margin:0 0 12px;line-height:1.6">${escHtml(review)}</p>
    <p style="margin:0 0 20px;line-height:1.6">${escHtml(follow)}</p>
    <p style="margin:0 0 24px"><a href="${escHtml(link)}" style="display:inline-block;background:#b8913f;color:#ffffff;text-decoration:none;padding:12px 22px;border-radius:8px;font-family:Arial,sans-serif;font-weight:bold">Ouvrir mon Espace Auteur</a></p>
    <p style="margin:0;font-size:13px;color:#6b7280;line-height:1.5">Gardez ce numéro de référence : il vous sera demandé pour toute question sur cet ouvrage. Cet e-mail est envoyé automatiquement, merci de ne pas y répondre.</p>
  </td></tr></table>
  <p style="font-size:12px;color:#9ca3af;margin-top:16px">KMG Bibliothèque — ${escHtml(site.replace(/^https?:\/\//, ""))}</p>
  </td></tr></table></body></html>`;

  const text = [
    hello, "", intro, "",
    `Titre : ${title}`, `Numéro de référence : ${i.reference}`, `Version : ${i.version}`, "Statut : en cours de vérification", "",
    review, "", `${follow} ${link}`, "", "KMG Bibliothèque",
  ].join("\n");

  return { subject, html, text };
}
