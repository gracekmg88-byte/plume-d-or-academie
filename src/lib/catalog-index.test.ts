import { describe, expect, it } from "vitest";
import { buildCatalogIndex, matchesCatalogFilters, type IndexablePublication } from "./catalog-index";
import { staticPageSeo } from "../seo/staticPages";

const p = (id: string, o: Partial<IndexablePublication>): IndexablePublication => ({
  id, title: `T${id}`, author: "Auteur A", category: "memoire", created_at: "2025-06-01T00:00:00Z", ...o,
});
const pubs = [
  p("1", { dewey_class: "370", keywords: ["Éducation", "Kinshasa"], institution: "Université de Kinshasa", publication_year: 2024 }),
  p("2", { dewey_class: "371", keywords: ["education"], institution: "université de kinshasa", language: "en" }),
  p("3", { dewey_class: "340", author: "Auteur B" }),
  p("4", { dewey_class: "999" }),
  p("5", {}),
];

describe("Index du catalogue", () => {
  it("disciplines par classe puis division, comptes, non classés", () => {
    const idx = buildCatalogIndex(pubs);
    expect(idx.total).toBe(5);
    expect(idx.disciplines).toHaveLength(1);
    expect(idx.disciplines[0]).toMatchObject({ key: "3", count: 2 });
    // 371 n'est pas une division (3 chiffres finissant par 0) : ignoré ; 999 non plus.
    expect(idx.disciplines[0].divisions.map((d) => d.label)).toEqual(["340 Droit", "370 Éducation"]);
    expect(idx.unclassified).toBe(3);
  });

  it("mots-clés et établissements regroupés sans accents ni majuscules ; années ; langues", () => {
    const idx = buildCatalogIndex(pubs);
    expect(idx.keywords[0]).toMatchObject({ label: "Éducation", count: 2 });
    expect(idx.institutions).toEqual([{ key: "universite de kinshasa", label: "Université de Kinshasa", count: 2 }]);
    expect(idx.years.map((y) => y.label)).toEqual(["2025", "2024"]);
    expect(idx.languages.find((l) => l.key === "en")?.label).toBe("Anglais");
  });

  it("filtres : classe, division, année, langue, établissement", () => {
    const ids = (f: Parameters<typeof matchesCatalogFilters>[1]) => pubs.filter((x) => matchesCatalogFilters(x, f)).map((x) => x.id);
    expect(ids({ discipline: "3" })).toEqual(["1", "3"]);
    expect(ids({ discipline: "370" })).toEqual(["1"]);
    expect(ids({ year: "2024" })).toEqual(["1"]);
    expect(ids({ language: "en" })).toEqual(["2"]);
    expect(ids({ institution: "UNIVERSITÉ DE KINSHASA" })).toEqual(["1", "2"]);
  });

  it("page /catalogue servie aux moteurs : liens filtrés", () => {
    const page = staticPageSeo("/catalogue", pubs.map((x) => ({ ...x, description: null, cover_image_url: null })))!;
    expect(page.bodyHtml).toContain('<h1>Index du catalogue</h1>');
    expect(page.bodyHtml).toContain('href="/bibliotheque?discipline=370">370 Éducation</a> (1)');
    expect(page.bodyHtml).toContain('href="/bibliotheque?annee=2024"');
  });
});
