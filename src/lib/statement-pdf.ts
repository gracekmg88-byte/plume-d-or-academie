// Relevé mensuel de rémunération au format PDF (généré dans le navigateur à partir du relevé
// clôturé enregistré dans la base : aucun chiffre n'est recalculé ici).
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { formatUSD, periodLabel, type Statement, type StatementBook } from "@/hooks/useAuthorSpace";

// Les polices standard du PDF n'encodent que le jeu Windows-1252 : on remplace le reste.
const CP1252_EXTRA = new Set("€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ");
export function safePdfText(text: string): string {
  return Array.from(text.replace(/[\u00a0\u202f\u2009]/g, " ").replace(/\u2212/g, "-"))
    .map((c) => (c.charCodeAt(0) <= 0xff || CP1252_EXTRA.has(c) ? c : "?"))
    .join("");
}

const safe = safePdfText;

const INK = rgb(0.12, 0.14, 0.2);
const MUTED = rgb(0.42, 0.45, 0.5);
const LINE = rgb(0.85, 0.86, 0.88);
const ACCENT = rgb(0.72, 0.53, 0.18);

function fitText(text: string, font: PDFFont, size: number, max: number) {
  let t = safe(text);
  while (t.length > 3 && font.widthOfTextAtSize(t, size) > max) t = t.slice(0, -2);
  return t === safe(text) ? t : `${t.trimEnd()}…`;
}

export async function buildStatementPdf(st: Statement, opts: { generatedAt?: Date } = {}) {
  const pdf = await PDFDocument.create();
  pdf.setTitle(safe(`Relevé ${periodLabel(st.period)} — ${st.author_name}`));
  pdf.setAuthor("KMG Bibliothèque");
  const page: PDFPage = pdf.addPage([595.28, 841.89]); // A4
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const M = 50;
  const W = page.getWidth() - 2 * M;
  let y = page.getHeight() - M;

  const text = (s: string, x: number, size = 10, font = regular, color = INK) => page.drawText(safe(s), { x, y, size, font, color });
  const right = (s: string, xRight: number, size = 10, font = regular, color = INK) =>
    page.drawText(safe(s), { x: xRight - font.widthOfTextAtSize(safe(s), size), y, size, font, color });
  const rule = (color = LINE, thickness = 0.8) => page.drawLine({ start: { x: M, y }, end: { x: M + W, y }, thickness, color });

  text("KMG Bibliothèque", M, 18, bold, INK);
  right("www.kmgbibliotheque.com", M + W, 9, regular, MUTED);
  y -= 16;
  text("Relevé mensuel de rémunération — programme auteurs", M, 11, regular, ACCENT);
  y -= 14; rule(ACCENT, 1.2); y -= 26;

  const meta: [string, string][] = [
    ["Auteur", st.author_name],
    ["Période", periodLabel(st.period)],
    ["Relevé n°", st.id.slice(0, 8).toUpperCase()],
    ["Clôturé le", st.closed_at ? new Date(st.closed_at).toLocaleDateString("fr-FR") : "—"],
  ];
  for (const [k, v] of meta) { text(k, M, 10, regular, MUTED); text(v, M + 90, 10, bold); y -= 16; }
  y -= 12;

  // Tableau des ouvrages
  const cols = { title: M, read: M + W - 230, eligible: M + W - 120, amount: M + W };
  text("Ouvrage", cols.title, 9, bold, MUTED);
  right("Pages lues", cols.read, 9, bold, MUTED);
  right("Pages admissibles", cols.eligible, 9, bold, MUTED);
  right("Montant", cols.amount, 9, bold, MUTED);
  y -= 6; rule(); y -= 16;
  const books = (Array.isArray(st.books) ? st.books : []) as unknown as StatementBook[];
  if (books.length === 0) { text("Aucune page admissible ce mois-ci.", M, 10, regular, MUTED); y -= 18; }
  for (const b of books) {
    if (y < 200) break;
    text(fitText(b.title, regular, 10, cols.read - M - 70), cols.title, 10);
    right(String(b.pages_read), cols.read, 10);
    right(String(b.eligible_pages), cols.eligible, 10);
    right(formatUSD(b.amount), cols.amount, 10);
    y -= 18;
  }
  rule(); y -= 26;

  // Calcul
  const pct = (Number(st.share_ratio) * 100).toLocaleString("fr-FR", { maximumFractionDigits: 4 });
  const rows: [string, string, boolean?][] = [
    ["Vos pages admissibles", String(st.eligible_pages)],
    ["Total des pages admissibles lues sur la plateforme", String(st.total_eligible_pages)],
    ["Pourcentage attribué", `${pct} %`],
    ["Fonds mensuel des auteurs", formatUSD(st.author_fund)],
    ["Montant gagné ce mois", formatUSD(st.amount_earned), true],
    ["Montant déjà payé (à la clôture)", formatUSD(st.paid_to_date)],
    ["Solde restant (à la clôture)", formatUSD(st.balance_after), true],
  ];
  for (const [k, v, strong] of rows) {
    text(k, M, 10, strong ? bold : regular, strong ? INK : MUTED);
    right(v, M + W, 10, strong ? bold : regular);
    y -= 18;
  }
  y -= 14; rule(); y -= 18;

  const notes = [
    "Calcul : fonds des auteurs = revenus nets admissibles du mois x part des auteurs (40 %).",
    "Votre montant = fonds des auteurs x (vos pages admissibles / total des pages admissibles), arrondi au centime inférieur.",
    "Une page est admissible lorsqu'elle a été réellement lue par un abonné, une seule fois par lecteur, ouvrage et mois.",
    "Ce relevé est figé depuis sa clôture ; toute correction ultérieure fait l'objet d'un ajustement motivé.",
    "Réclamation possible dans les 90 jours suivant la publication du relevé.",
  ];
  for (const n of notes) { text(n, M, 8, regular, MUTED); y -= 12; }

  y = M;
  text(`Document généré le ${(opts.generatedAt ?? new Date()).toLocaleDateString("fr-FR")} depuis l'Espace Auteur KMG Bibliothèque.`, M, 8, regular, MUTED);

  return pdf.save();
}

export async function downloadStatementPdf(st: Statement) {
  const bytes = await buildStatementPdf(st);
  const blob = new Blob([bytes], { type: "application/pdf" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `releve-kmg-${st.period.slice(0, 7)}-${st.author_name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}.pdf`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
