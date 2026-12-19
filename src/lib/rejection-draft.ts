import type { ReviewCheck } from "@/hooks/useSubmissionReview";

/** Ce que l'étudiant doit corriger, en mots simples. Les autres contrôles restent réservés à l'administration. */
const REASONS: Record<string, string> = {
  pdf: "le fichier PDF ne s'ouvre pas",
  complete: "le document est incomplet : envoyez le fichier entier",
  kind: "le document envoyé ne correspond pas au type de travail indiqué",
  structure: "certaines parties du travail manquent",
  match_title: "le titre de la fiche n'est pas celui du document",
  match_author: "le nom indiqué sur la fiche n'est pas celui du document",
  match_university: "l'université n'est pas indiquée ou ne correspond pas",
  match_year: "l'année académique n'est pas indiquée ou ne correspond pas",
  year_format: "l'année académique est mal écrite (exemple : 2025-2026)",
  description_match: "le résumé ne correspond pas au document",
  summary: "le résumé est absent ou trop court",
  cover: "il manque une image de couverture correcte",
  same_title: "ce titre existe déjà dans la bibliothèque",
  same_file: "ce fichier a déjà été déposé",
  copy: "une partie du texte se retrouve dans un autre ouvrage",
  ai_contenu_haineux: "certains passages ne respectent pas nos règles de publication",
  ai_contenu_sexuel_explicite: "certains passages ne respectent pas nos règles de publication",
  ai_incitation_violence: "certains passages ne respectent pas nos règles de publication",
  ai_donnees_personnelles: "le document contient des données personnelles à retirer",
};
const MAX = 500;

/** Motif de refus proposé à partir du rapport (vide si rien à reprocher). Les problèmes sérieux viennent en premier. */
export function rejectionDraft(checks: ReviewCheck[]): string {
  const bad = [...checks.filter((c) => c.level === "blocking"), ...checks.filter((c) => c.level === "warning")];
  const reasons = [...new Set(bad.map((c) => REASONS[c.id]).filter(Boolean))];
  if (!reasons.length) return "";
  const start = "Votre travail ne peut pas encore être publié :";
  const end = "\nCorrigez ces points, puis déposez-le à nouveau.";
  let body = "";
  for (const r of reasons) {
    const line = `\n- ${r}`;
    if (start.length + body.length + line.length + end.length > MAX) break;
    body += line;
  }
  return start + body + end;
}
