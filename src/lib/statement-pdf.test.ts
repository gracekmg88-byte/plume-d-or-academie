import { describe, it, expect } from "vitest";
import { PDFDocument } from "pdf-lib";
import { buildStatementPdf } from "./statement-pdf";
import type { Statement } from "@/hooks/useAuthorSpace";

const st = {
  id: "0f3c2a10-0000-4000-8000-000000000001", pool_id: "p", period: "2026-10-01", author_profile_id: "a",
  author_name: "Éloïse Mbuyi — « L'Aîné »", eligible_pages: 10000, total_eligible_pages: 100000, share_ratio: 0.1,
  author_fund: 2000, amount_earned: 200, paid_to_date: 0, balance_after: 200, status: "closed",
  closed_at: "2026-11-02T10:00:00Z", created_at: "", updated_at: "",
  books: [{ publication_id: "b", title: "Un très long titre d'ouvrage avec des caractères spéciaux ≥ ✓ et des accents éàçù qui dépasse la largeur de la colonne", pages_read: 12000, eligible_pages: 10000, amount: 200 }],
} as unknown as Statement;

describe("relevé PDF", () => {
  it("produit un PDF d'une page A4, même avec accents et caractères hors police", async () => {
    const bytes = await buildStatementPdf(st, { generatedAt: new Date("2026-11-02") });
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe("%PDF-");
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBe(1);
    expect(doc.getTitle()).toContain("octobre 2026");
  });
});
