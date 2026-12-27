// Contrat de partenariat au format PDF, généré dans le navigateur à partir du contrat enregistré.
// Aucune signature n'est apposée : les deux parties signent le document imprimé.
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { safePdfText as safe } from "@/lib/statement-pdf";
import { contractArticles, contractParties, type PartnershipContract } from "@/lib/partnership";

const INK = rgb(0.12, 0.14, 0.2);
const MUTED = rgb(0.42, 0.45, 0.5);
const ACCENT = rgb(0.72, 0.53, 0.18);
const M = 56;
const BOTTOM = 70;

export function wrapText(text: string, font: PDFFont, size: number, max: number): string[] {
  const lines: string[] = [];
  let line = "";
  // Espace insécable avant « : ; ? ! » » et après « « » : pas de ponctuation seule en début de ligne.
  const glued = safe(text).replace(/\s+/g, " ").replace(/ ([:;?!»])/g, "\u00a0$1").replace(/« /g, "«\u00a0");
  for (let word of glued.split(" ").filter(Boolean)) {
    // Mot plus large que la ligne (longue adresse e-mail) : coupé.
    while (font.widthOfTextAtSize(word, size) > max) {
      let n = word.length;
      while (n > 1 && font.widthOfTextAtSize(word.slice(0, n), size) > max) n--;
      if (line) { lines.push(line); line = ""; }
      lines.push(word.slice(0, n));
      word = word.slice(n);
    }
    const next = line ? `${line} ${word}` : word;
    if (font.widthOfTextAtSize(next, size) > max) { lines.push(line); line = word; } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

export async function buildPartnershipPdf(c: PartnershipContract): Promise<Uint8Array> {
  const t = c.terms;
  const pdf = await PDFDocument.create();
  pdf.setTitle(safe(`Contrat de partenariat ${c.reference} — ${t.institution_name}`));
  pdf.setAuthor("KMG Bibliothèque");
  const regular = await pdf.embedFont(StandardFonts.TimesRoman);
  const bold = await pdf.embedFont(StandardFonts.TimesRomanBold);
  let page: PDFPage;
  let y = 0;
  const newPage = () => { page = pdf.addPage([595.28, 841.89]); y = 841.89 - M; };
  newPage();
  const W = 595.28 - 2 * M;

  const write = (text: string, o: { font?: PDFFont; size?: number; color?: typeof INK; center?: boolean; gap?: number } = {}) => {
    const { font = regular, size = 11, color = INK, center = false, gap = 6 } = o;
    for (const line of wrapText(text, font, size, W)) {
      if (y < BOTTOM) newPage();
      page.drawText(line, { x: center ? M + (W - font.widthOfTextAtSize(line, size)) / 2 : M, y, size, font, color });
      y -= size * 1.35;
    }
    y -= gap;
  };

  write("KMG BIBLIOTHÈQUE", { font: bold, size: 12, color: ACCENT, center: true, gap: 8 });
  write("Contrat de partenariat universitaire", { font: bold, size: 20, center: true, gap: 0 });
  write(`N° ${c.reference}`, { color: MUTED, center: true, gap: 4 });
  page!.drawLine({ start: { x: M, y: y + 4 }, end: { x: M + W, y: y + 4 }, thickness: 1.2, color: ACCENT });
  y -= 18;

  write("Entre les soussignés :", { font: bold });
  contractParties(t).forEach((p) => write(p));
  write("Il a été convenu ce qui suit :", { font: bold, gap: 10 });

  contractArticles(t).forEach((a, i) => {
    if (y < BOTTOM + 55) newPage(); // pas de titre seul en bas de page
    write(`Article ${i + 1}. ${a.title}`, { font: bold, size: 12, gap: 2 });
    a.paragraphs.forEach((p) => write(p, { gap: 4 }));
    y -= 6;
  });

  if (y < BOTTOM + 155) newPage();
  write("Fait à ........................................, le ........................................, en deux exemplaires originaux, un pour chaque partie.", { gap: 16 });
  const col = W / 2 - 10;
  const top = y;
  [
    { x: M, party: "Pour KMG", name: t.kmg_signatory_name, title: t.kmg_signatory_title },
    { x: M + W / 2 + 10, party: "Pour l'Université", name: t.signatory_name, title: t.signatory_title },
  ].forEach((s) => {
    y = top;
    const put = (text: string, font: PDFFont, size: number, color = INK) => {
      for (const l of wrapText(text, font, size, col)) { page.drawText(l, { x: s.x, y, size, font, color }); y -= size * 1.35; }
    };
    put(s.party, bold, 12);
    put(s.name.trim() || "Nom : ........................................", regular, 11);
    put(s.title.trim() || "Fonction : ...................................", regular, 11, MUTED);
    y -= 6;
    put("Signature et cachet :", regular, 10, MUTED);
  });

  const pages = pdf.getPages();
  pages.forEach((p, i) => {
    p.drawLine({ start: { x: M, y: 50 }, end: { x: M + W, y: 50 }, thickness: 0.6, color: MUTED });
    p.drawText(safe(`Contrat n° ${c.reference}`), { x: M, y: 37, size: 9, font: regular, color: MUTED });
    const right = safe(`Paraphes : ..............  ..............     Page ${i + 1}/${pages.length}`);
    p.drawText(right, { x: M + W - regular.widthOfTextAtSize(right, 9), y: 37, size: 9, font: regular, color: MUTED });
  });
  return pdf.save();
}

export async function downloadPartnershipPdf(c: PartnershipContract) {
  const bytes = await buildPartnershipPdf(c);
  const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `contrat-partenariat-${c.reference}.pdf`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
