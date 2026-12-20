// Messages de l'administration aux auteurs : demande de paiement et remarques du robot.
// Le texte affiché à l'écran est exactement celui qui part par e-mail ou par WhatsApp.
import { normalizePhone } from "../../supabase/functions/_shared/profile-check";
import type { PaymentSettings } from "@/hooks/usePaymentSettings";
import type { ReviewCheck } from "@/hooks/useSubmissionReview";

/** Montant proposé selon le volume ; null si aucun tarif n'est réglé. */
export function suggestedFee(pages: number | null | undefined, perPage: number, minimum: number): number | null {
  if (!pages || !(perPage > 0)) return null;
  return Math.max(Math.round(pages * perPage * 100) / 100, minimum || 0);
}

/** « 25 » ou « 25,50 ». */
export function feeText(amount: number): string {
  return Number.isInteger(amount) ? String(amount) : amount.toFixed(2).replace(".", ",");
}

/** « 25,5 », « 25.50 » → nombre ; null si la saisie n'est pas un montant positif (2 décimales au plus). */
export function parseFee(raw: string): number | null {
  const s = raw.trim().replace(",", ".");
  if (!/^\d{1,5}(\.\d{1,2})?$/.test(s)) return null;
  const n = Number(s);
  return n > 0 && n <= 10000 ? n : null;
}

interface Work { name: string; title: string; reference: string }

export function paymentMessage(w: Work & { pages: number | null; amount: number; pay: PaymentSettings }): string {
  const p = w.pay;
  return [
    `Bonjour ${w.name},`,
    "",
    `Bonne nouvelle : votre ouvrage « ${w.title} » (${w.reference}) remplit les conditions de publication de KMG Bibliothèque.`,
    "",
    "Avant sa mise en ligne, il reste à régler les frais de publication" +
      `${w.pages ? `, calculés selon le volume de l'ouvrage (${w.pages} pages)` : ", fixés selon le volume de l'ouvrage"} :`,
    `Montant : ${feeText(w.amount)} USD`,
    "",
    "Comment payer :",
    `- Mobile Money : ${p.payment_mobile_number} (nom : ${p.payment_mobile_name})`,
    `- Virement bancaire : ${p.payment_bank_name}, compte ${p.payment_bank_account} (bénéficiaire : ${p.payment_bank_beneficiary})`,
    "",
    `Indiquez la référence ${w.reference}, puis envoyez la preuve de paiement sur WhatsApp au ${p.payment_whatsapp}.`,
    "Dès que le paiement est confirmé, votre ouvrage est mis en ligne dans le catalogue.",
    "",
    "L'équipe KMG Bibliothèque",
  ].join("\n");
}

/** Vrai si le message annonce bien ce montant (après une modification à la main). */
export function messageHasAmount(message: string, amount: number): boolean {
  return message.includes(`Montant : ${feeText(amount)} USD`);
}

/** Remarques du robot sous forme de message (l'e-mail ajoute « Bonjour ») ; vide s'il n'y a rien à corriger. */
export function robotRemarksMessage(w: Omit<Work, "name"> & { checks: ReviewCheck[] }): string {
  const line = (c: ReviewCheck) => `- ${c.label}${c.detail ? ` : ${c.detail}` : ""}`;
  const must = w.checks.filter((c) => c.level === "blocking").map(line);
  const should = w.checks.filter((c) => c.level === "warning").map(line);
  if (!must.length && !should.length) return "";
  return [
    `Nous avons vérifié votre ouvrage « ${w.title} » (${w.reference}). Voici ce qu'il faut revoir avant sa mise en ligne.`,
    ...(must.length ? ["", "À corriger obligatoirement :", ...must] : []),
    ...(should.length ? ["", "À améliorer :", ...should] : []),
    "",
    "Ouvrez votre Espace Auteur, corrigez ces points, puis renvoyez l'ouvrage : https://www.kmgbibliotheque.com/espace-auteur",
    "",
    "L'équipe KMG Bibliothèque",
  ].join("\n");
}

/** WhatsApp de KMG Bibliothèque (page Contact, pied de page). */
export const KMG_WHATSAPP_URL = `https://wa.me/243998102000?text=${encodeURIComponent("Bonjour KMG Bibliothèque, ")}`;

/** Numéro d'un auteur de RDC écrit sans 0 ni indicatif (« 825932544 ») ou sans « + » (« 243825932544 ») : complété. */
export function authorPhone(phone: string | null | undefined, country: string | null | undefined): string | null {
  const raw = (phone ?? "").trim();
  const digits = raw.replace(/\D/g, "");
  const c = (country ?? "").toLowerCase();
  const rdc = !/brazza/.test(c) && /congo|r\.?\s*d\.?\s*c/.test(c);
  if (!raw.startsWith("+") && /^243[89]\d{8}$/.test(digits)) return `+${digits}`;
  if (rdc && !raw.startsWith("+") && /^[89]\d{8}$/.test(digits)) return `+243${digits}`;
  return raw || null;
}

/** Lien qui ouvre WhatsApp avec le message déjà écrit ; null si le numéro est inutilisable. */
export function whatsappLink(phone: string | null | undefined, message: string): string | null {
  const n = normalizePhone(phone);
  return n ? `https://wa.me/${n.slice(1)}?text=${encodeURIComponent(message)}` : null;
}
