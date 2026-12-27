import { describe, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import { PARTNERSHIP_OFFERS, applyOffer, contractArticles, contractParties, emptyTerms, formatAmount, longDate, missingFields, numberToFrench, type PartnershipContract } from "./partnership";
import { buildPartnershipPdf } from "./partnership-pdf";
import { STATIC_PAGES } from "@/seo/staticPages";

const today = new Date(2026, 11, 27);
const full = { ...emptyTerms(undefined, today), institution_name: "Université d'Essai" };
const all = (t = full) => contractArticles(t).flatMap((a) => a.paragraphs).join("\n");

describe("contrat de partenariat", () => {
  it("écrit les montants en lettres", () => {
    const cases: [number, string][] = [
      [0, "zéro"], [21, "vingt et un"], [71, "soixante et onze"], [80, "quatre-vingts"], [81, "quatre-vingt-un"], [91, "quatre-vingt-onze"],
      [99, "quatre-vingt-dix-neuf"], [300, "trois cents"], [750, "sept cent cinquante"], [1000, "mille"], [1500, "mille cinq cents"],
      [3000, "trois mille"], [80000, "quatre-vingt mille"], [200000, "deux cent mille"],
    ];
    for (const [n, s] of cases) expect(numberToFrench(n)).toBe(s);
    expect(formatAmount(1500)).toBe("1 500 USD");
    expect(longDate("2027-01-01")).toBe("1er janvier 2027");
  });
  it("reprend prix, comptes, travaux et tranches", () => {
    const t = { ...applyOffer(full, PARTNERSHIP_OFFERS[3]), payment: "twice" as const };
    expect(all(t)).toContain("1 500 USD (mille cinq cents dollars américains)");
    expect(all(t)).toContain("jusqu'à 400 comptes");
    expect(all(t)).toContain("jusqu'à 250 travaux");
    expect(all(t)).toContain("deux tranches");
  });
  it("pilote : gratuit, sans clause de paiement", () => {
    const s = all(applyOffer(full, PARTNERSHIP_OFFERS[0]));
    expect(s).toContain("à titre gratuit");
    expect(s).not.toContain("dollars américains");
  });
  it("signale les champs vides et les imprime en pointillés", () => {
    expect(missingFields(full)).toContain("adresse de l'université");
    expect(contractParties(full)[1]).toContain("siège à ....");
  });
  it("informations légales de KMG : absentes si vides, imprimées si remplies", () => {
    expect(contractParties(full)[0]).toContain("(www.kmgbibliotheque.com), représenté par Grâce KOT MUNON");
    expect(contractParties(full)[0]).not.toMatch(/RCCM|Nat\.|impôt|siège|\.{4}/);
    expect(missingFields(full).join()).not.toContain("KMG");
    expect(contractParties({ ...full, kmg_rccm: "RCCM-ESSAI" })[0]).toContain("RCCM : RCCM-ESSAI, représenté");
  });
  it("reprend l'identité de KMG, pas celle de l'université précédente", () => {
    const n = emptyTerms({ ...full, kmg_rccm: "RCCM-ESSAI", special_terms: "x" }, today);
    expect([n.kmg_rccm, n.institution_name, n.special_terms]).toEqual(["RCCM-ESSAI", "", ""]);
  });
  it("PDF valide, y compris avec un très long mot et beaucoup de clauses", async () => {
    const c = { id: "x", reference: "PART-2026-0001", status: "draft", created_at: "", updated_at: "", signed_at: null,
      terms: { ...full, institution_email: "a".repeat(190), special_terms: "Clause négociée ✓ avec l'établissement.\n".repeat(80) } } as PartnershipContract;
    const doc = await PDFDocument.load(await buildPartnershipPdf(c));
    expect(doc.getPageCount()).toBeGreaterThan(3);
    expect(doc.getTitle()).toContain("PART-2026-0001");
  });
  it("la page servie aux moteurs de recherche affiche les mêmes prix", () => {
    const s = STATIC_PAGES["/partenariat-universites"].paragraphs.join(" ");
    for (const o of PARTNERSHIP_OFFERS.filter((x) => x.amount)) expect(s).toContain(formatAmount(o.amount));
  });
});
