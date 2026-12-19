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

// ─── E-mails de décision (vérification, corrections, approbation, publication, refus, compte auteur) ──

export type DecisionKind =
  | "under_review" | "changes_requested" | "approved" | "published" | "rejected"
  | "profile_approved" | "profile_rejected" | "profile_suspended";

export const DECISION_KINDS: DecisionKind[] = [
  "under_review", "changes_requested", "approved", "published", "rejected",
  "profile_approved", "profile_rejected", "profile_suspended",
];

export interface PaymentInput {
  title: string;
  reference: string;
  /** Montant en USD, déjà fixé par l'administration. */
  amount: number;
  /** Message écrit par l'administration (salutation, coordonnées de paiement), recopié tel quel. */
  message: string;
  siteUrl: string;
}

/** E-mail « frais de publication » : l'ouvrage est approuvé, il reste à payer avant la mise en ligne. */
export function buildPaymentEmail(i: PaymentInput): { subject: string; html: string; text: string } {
  const title = oneLine(i.title);
  const link = `${i.siteUrl.replace(/\/+$/, "")}/espace-auteur`;
  const amount = `${Number.isInteger(i.amount) ? i.amount : i.amount.toFixed(2).replace(".", ",")} USD`;
  const subject = `Ouvrage approuvé, frais de publication à régler : « ${title} » (${oneLine(i.reference)})`;
  const html = `<!doctype html><html lang="fr"><body style="margin:0;background:#f6f3ea;font-family:Georgia,'Times New Roman',serif;color:#1f2937">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
  <table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid #e5dcc3;border-radius:12px">
  <tr><td style="background:#0f172a;border-radius:12px 12px 0 0;padding:20px 28px;color:#e8c46a;font-size:20px;letter-spacing:1px">KMG BIBLIOTHÈQUE</td></tr>
  <tr><td style="padding:28px">
    <h1 style="font-size:20px;margin:0 0 12px;color:#0f172a">Ouvrage approuvé : frais de publication</h1>
    <table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 16px;background:#fdf8f3;border-left:4px solid #b8913f;width:100%"><tr><td style="padding:12px 16px;font-family:Arial,sans-serif;font-size:14px;line-height:1.6">
      <strong>Titre :</strong> ${escHtml(title)}<br>
      <strong>Numéro de référence :</strong> ${escHtml(i.reference)}<br>
      <strong>Montant à payer :</strong> ${escHtml(amount)}
    </td></tr></table>
    <div style="margin:0 0 20px;font-family:Arial,sans-serif;font-size:14px;line-height:1.6;white-space:pre-wrap">${escHtml(i.message.trim())}</div>
    <p style="margin:0 0 24px"><a href="${escHtml(link)}" style="display:inline-block;background:#b8913f;color:#ffffff;text-decoration:none;padding:12px 22px;border-radius:8px;font-family:Arial,sans-serif;font-weight:bold">Ouvrir mon Espace Auteur</a></p>
    <p style="margin:0;font-size:13px;color:#6b7280;line-height:1.5">Cet e-mail est envoyé automatiquement, merci de ne pas y répondre.</p>
  </td></tr></table></td></tr></table></body></html>`;
  return { subject, html, text: `${i.message.trim()}\n\nMon Espace Auteur : ${link}` };
}

export interface DecisionInput {
  kind: DecisionKind;
  name: string | null;
  /** Ouvrage concerné (absent pour les décisions sur le compte auteur). */
  title?: string | null;
  reference?: string | null;
  /** Observations de l'équipe (corrections à faire, motif du refus…), recopiées telles quelles. */
  note?: string | null;
  siteUrl: string;
}

type DecisionText = { subject: string; heading: string; intro: string; next: string; noteLabel?: string; button: string };

function decisionText(i: DecisionInput): DecisionText {
  const t = oneLine(i.title ?? "");
  const ref = i.reference ? ` (${i.reference})` : "";
  const work = `votre ouvrage « ${t} »`;
  switch (i.kind) {
    case "under_review":
      return { subject: `Vérification en cours : « ${t} »${ref}`, heading: "Vérification en cours",
        intro: `L'équipe KMG a commencé la vérification de ${work}.`,
        next: "Vous serez prévenu dès qu'une décision sera prise : approbation, ou demande de corrections si quelque chose doit être revu.",
        button: "Suivre mon ouvrage" };
    case "changes_requested":
      return { subject: `Corrections demandées : « ${t} »${ref}`, heading: "Corrections demandées",
        intro: `Après vérification de ${work}, l'équipe KMG vous demande quelques corrections avant de pouvoir le publier.`,
        next: "Ouvrez votre Espace Auteur, apportez les corrections puis envoyez la nouvelle version : nous la vérifierons à nouveau.",
        noteLabel: "Corrections à apporter", button: "Corriger mon ouvrage" };
    case "approved":
      return { subject: `Ouvrage approuvé : « ${t} »${ref}`, heading: "Ouvrage approuvé 🎉",
        intro: `Bonne nouvelle : ${work} a été approuvé par l'équipe KMG.`,
        next: "Il sera publié prochainement dans le catalogue de la bibliothèque. Vous recevrez un e-mail dès sa mise en ligne.",
        noteLabel: "Message de l'équipe", button: "Voir mon Espace Auteur" };
    case "published":
      return { subject: `Votre ouvrage est en ligne : « ${t} »${ref}`, heading: "Ouvrage publié 🎉",
        intro: `${work.charAt(0).toUpperCase() + work.slice(1)} est maintenant disponible dans le catalogue de KMG Bibliothèque.`,
        next: "Les pages lues par les abonnés Premium comptent pour votre rémunération : suivez vos lectures et vos revenus dans votre Espace Auteur. Partagez votre livre autour de vous !",
        button: "Voir mes statistiques" };
    case "rejected":
      return { subject: `Décision sur votre ouvrage « ${t} »${ref}`, heading: "Ouvrage non retenu",
        intro: `Après examen, l'équipe KMG n'a pas pu retenir ${work} pour publication.`,
        next: "Pour toute question, répondez depuis votre Espace Auteur ou contactez-nous en citant le numéro de référence.",
        noteLabel: "Motif", button: "Ouvrir mon Espace Auteur" };
    case "profile_approved":
      return { subject: "Votre compte auteur KMG est validé", heading: "Compte auteur validé ✅",
        intro: "Votre demande pour rejoindre l'Espace Auteur de KMG Bibliothèque a été acceptée.",
        next: "Vous pouvez dès maintenant soumettre vos ouvrages depuis votre Espace Auteur : informations, fichier PDF, couverture, puis acceptation du contrat.",
        noteLabel: "Message de l'équipe", button: "Soumettre un ouvrage" };
    case "profile_rejected":
      return { subject: "Votre demande de compte auteur KMG", heading: "Demande non retenue",
        intro: "Après examen, l'équipe KMG n'a pas pu valider votre demande de compte auteur.",
        next: "Vous pouvez compléter votre profil et présenter une nouvelle demande depuis l'Espace Auteur.",
        noteLabel: "Motif", button: "Ouvrir l'Espace Auteur" };
    case "profile_suspended":
      return { subject: "Votre compte auteur KMG est suspendu", heading: "Compte auteur suspendu",
        intro: "Votre compte auteur KMG Bibliothèque a été suspendu par l'équipe.",
        next: "Pour en savoir plus ou demander sa réactivation, contactez-nous depuis le site.",
        noteLabel: "Motif", button: "Ouvrir l'Espace Auteur" };
  }
}

export function buildDecisionEmail(i: DecisionInput): { subject: string; html: string; text: string } {
  const site = i.siteUrl.replace(/\/+$/, "");
  const d = decisionText(i);
  const subject = oneLine(d.subject);
  const hello = `Bonjour${i.name ? " " + oneLine(i.name) : ""},`;
  const link = `${site}/espace-auteur`;
  const note = (i.note ?? "").trim();
  const showNote = !!(note && d.noteLabel);
  const isWork = !i.kind.startsWith("profile_");

  const html = `<!doctype html><html lang="fr"><body style="margin:0;background:#f6f3ea;font-family:Georgia,'Times New Roman',serif;color:#1f2937">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
  <table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid #e5dcc3;border-radius:12px">
  <tr><td style="background:#0f172a;border-radius:12px 12px 0 0;padding:20px 28px;color:#e8c46a;font-size:20px;letter-spacing:1px">KMG BIBLIOTHÈQUE</td></tr>
  <tr><td style="padding:28px">
    <p style="margin:0 0 12px">${escHtml(hello)}</p>
    <h1 style="font-size:20px;margin:0 0 12px;color:#0f172a">${escHtml(d.heading)}</h1>
    <p style="margin:0 0 12px;line-height:1.6">${escHtml(d.intro)}</p>
    ${isWork ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 16px;background:#fdf8f3;border-left:4px solid #b8913f;width:100%"><tr><td style="padding:12px 16px;font-family:Arial,sans-serif;font-size:14px;line-height:1.6">
      <strong>Titre :</strong> ${escHtml(oneLine(i.title ?? ""))}<br>
      <strong>Numéro de référence :</strong> ${escHtml(i.reference ?? "")}
    </td></tr></table>` : ""}
    ${showNote ? `<p style="margin:0 0 6px;font-family:Arial,sans-serif;font-size:14px;font-weight:bold">${escHtml(d.noteLabel)} :</p>
    <div style="margin:0 0 16px;padding:12px 16px;border:1px solid #e5dcc3;border-radius:8px;background:#fafafa;font-family:Arial,sans-serif;font-size:14px;line-height:1.6;white-space:pre-wrap">${escHtml(note)}</div>` : ""}
    <p style="margin:0 0 20px;line-height:1.6">${escHtml(d.next)}</p>
    <p style="margin:0 0 24px"><a href="${escHtml(link)}" style="display:inline-block;background:#b8913f;color:#ffffff;text-decoration:none;padding:12px 22px;border-radius:8px;font-family:Arial,sans-serif;font-weight:bold">${escHtml(d.button)}</a></p>
    <p style="margin:0;font-size:13px;color:#6b7280;line-height:1.5">Cet e-mail est envoyé automatiquement, merci de ne pas y répondre.</p>
  </td></tr></table>
  <p style="font-size:12px;color:#9ca3af;margin-top:16px">KMG Bibliothèque — ${escHtml(site.replace(/^https?:\/\//, ""))}</p>
  </td></tr></table></body></html>`;

  const text = [
    hello, "", d.heading, "", d.intro, "",
    ...(isWork ? [`Titre : ${oneLine(i.title ?? "")}`, `Numéro de référence : ${i.reference ?? ""}`, ""] : []),
    ...(showNote ? [`${d.noteLabel} :`, note, ""] : []),
    d.next, "", `${d.button} : ${link}`, "", "KMG Bibliothèque",
  ].join("\n");

  return { subject, html, text };
}
