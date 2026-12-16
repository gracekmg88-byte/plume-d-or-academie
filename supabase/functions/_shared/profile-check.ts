// Robot de vérification des profils Espace Auteur — logique pure, sans accès réseau.
// Utilisée par la fonction « review-author-profile » et testée par vitest
// (src/lib/profile-check.test.ts).

import type { CheckLevel, ReviewCheck } from "./submission-check.ts";

export const PROFILE_RULES = {
  minBio: 30,
  goodBio: 150,
};

/** Nom comparable : minuscules, sans accents, espaces simples. */
export function normalizeName(name: string | null | undefined): string {
  return (name ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Mêmes mots dans un ordre quelconque (« KOT MUNON Grâce » = « Grâce Kot Munon »). */
export function sameName(a: string | null | undefined, b: string | null | undefined): boolean {
  const wa = normalizeName(a).split(" ").filter(Boolean).sort().join(" ");
  const wb = normalizeName(b).split(" ").filter(Boolean).sort().join(" ");
  return wa.length > 0 && wa === wb;
}

/**
 * Téléphone normalisé en format international (+243…) ; null s'il est invalide.
 * RDC : 9 chiffres après l'indicatif (ex. 0812345678 → +243812345678).
 */
export function normalizePhone(raw: string | null | undefined): string | null {
  const s = (raw ?? "").trim();
  if (!s) return null;
  let digits = s.replace(/[^\d+]/g, "");
  if (digits.startsWith("00")) digits = "+" + digits.slice(2);
  if (!digits.startsWith("+")) {
    // Numéro local congolais : 0 + 9 chiffres.
    if (/^0\d{9}$/.test(digits)) return "+243" + digits.slice(1);
    return null;
  }
  const body = digits.slice(1);
  if (!/^\d+$/.test(body)) return null;
  if (body.startsWith("243")) return body.length === 12 ? "+" + body : null;
  return body.length >= 8 && body.length <= 15 ? "+" + body : null;
}

const LINK_RE = /(https?:\/\/|www\.|[a-z0-9._-]+@[a-z0-9-]+\.[a-z])/i;

/** Lien, adresse e-mail ou numéro de téléphone (au moins 9 chiffres, commençant par + ou 0). */
export function hasContact(text: string): boolean {
  if (LINK_RE.test(text)) return true;
  for (const m of text.matchAll(/[+0]\d[\d\s.-]{6,}\d/g)) {
    if (m[0].replace(/\D/g, "").length >= 9) return true;
  }
  return false;
}

export interface ProfileInput {
  pen_name: string;
  legal_name: string | null;
  biography: string | null;
  phone: string | null;
  country: string | null;
  city: string | null;
  emailConfirmed: boolean;
}

/** Contrôles déterministes du profil (sans la base ni l'IA). */
export function profileChecks(p: ProfileInput): ReviewCheck[] {
  const out: ReviewCheck[] = [];
  const pen = (p.pen_name ?? "").trim();
  const legal = (p.legal_name ?? "").trim();
  const bio = (p.biography ?? "").trim();

  if (!/\p{L}/u.test(pen) || hasContact(pen)) {
    out.push({ id: "pen_name", level: "blocking", label: "Nom d'auteur invalide", detail: "Le nom d'auteur doit être un nom, sans lien, adresse ni numéro." });
  } else {
    out.push({ id: "pen_name", level: "ok", label: "Nom d'auteur correct" });
  }

  const words = legal.split(/\s+/).filter(Boolean);
  if (!legal) {
    out.push({ id: "legal_name", level: "blocking", label: "Nom complet absent", detail: "Il est indispensable pour le contrat et les paiements." });
  } else if (/\d/.test(legal) || !/^[\p{L}\s'’.,()-]+$/u.test(legal)) {
    out.push({ id: "legal_name", level: "blocking", label: "Nom complet invalide", detail: "Lettres seulement : nom, post-nom et prénom tels qu'ils figurent sur la pièce d'identité." });
  } else if (words.length < 2) {
    out.push({ id: "legal_name", level: "warning", label: "Nom complet incomplet", detail: "Indiquez au moins le nom et le prénom (tels que sur la pièce d'identité)." });
  } else {
    out.push({ id: "legal_name", level: "ok", label: "Nom complet renseigné" });
  }

  if (bio.length < PROFILE_RULES.minBio) {
    out.push({ id: "bio", level: "blocking", label: "Biographie trop courte" });
  } else if (bio.length < PROFILE_RULES.goodBio) {
    out.push({ id: "bio", level: "warning", label: "Biographie courte", detail: `${bio.length} caractères : ${PROFILE_RULES.goodBio} au moins sont conseillés (parcours, domaines d'écriture, publications).` });
  } else {
    out.push({ id: "bio", level: "ok", label: "Biographie suffisante" });
  }
  if (hasContact(bio)) {
    out.push({ id: "bio_contact", level: "warning", label: "Coordonnées dans la biographie", detail: "La biographie est publique : retirez-en les numéros, adresses e-mail et liens." });
  }

  if (!p.phone?.trim()) {
    out.push({ id: "phone", level: "warning", label: "Téléphone absent", detail: "Il sert à vous contacter et à vous payer par Mobile Money." });
  } else if (!normalizePhone(p.phone)) {
    out.push({ id: "phone", level: "warning", label: "Numéro de téléphone invalide", detail: "Format attendu : +243 suivi de 9 chiffres (ou 0 suivi de 9 chiffres)." });
  } else {
    out.push({ id: "phone", level: "ok", label: "Téléphone valide" });
  }

  if (!p.country?.trim() || !p.city?.trim()) {
    out.push({ id: "place", level: "warning", label: "Pays ou ville absent" });
  }

  out.push(p.emailConfirmed
    ? { id: "email", level: "ok", label: "Adresse e-mail confirmée" }
    : { id: "email", level: "warning", label: "Adresse e-mail non confirmée", detail: "Confirmez votre adresse avec le lien reçu par e-mail." });

  return out;
}

export type { CheckLevel, ReviewCheck };
