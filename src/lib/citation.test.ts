import { describe, expect, it } from "vitest";
import { buildCitation } from "./citation";

const accessed = new Date(2026, 11, 12);
const memoire = {
  title: "Coupe géologique de la rivière Dilala",
  author: "Jean Kabongo Mukendi",
  category: "memoire",
  createdAt: "2026-11-04T10:00:00Z",
  url: "https://www.kmgbibliotheque.com/memoire/coupe-geologique-de-la-riviere-dilala-843f94",
  publicationNumber: "KMG-MEM-2026-001",
  accessed,
};

describe("Citer ce document", () => {
  it("APA 7 : auteur, année, titre [type], éditeur, adresse", () => {
    const c = buildCitation("apa", memoire);
    expect(c.text).toBe(
      "Jean Kabongo Mukendi. (2026). Coupe géologique de la rivière Dilala [Mémoire]. KMG Bibliothèque. https://www.kmgbibliotheque.com/memoire/coupe-geologique-de-la-riviere-dilala-843f94",
    );
    expect(c.italic).toBe(memoire.title);
  });

  it("ISO 690 : auteur en capitales, [en ligne], numéro KMG, date de consultation", () => {
    const c = buildCitation("iso690", memoire);
    expect(c.text).toBe(
      "JEAN KABONGO MUKENDI. Coupe géologique de la rivière Dilala [en ligne]. Mémoire. KMG Bibliothèque, 2026. N° KMG-MEM-2026-001. Disponible sur : https://www.kmgbibliotheque.com/memoire/coupe-geologique-de-la-riviere-dilala-843f94 (consulté le 12 décembre 2026).",
    );
  });

  it("MLA 9 pour un livre : pas de type, date de consultation en anglais", () => {
    const c = buildCitation("mla", { ...memoire, category: "livre", title: "Le pouvoir des mots", publicationNumber: null });
    expect(c.text).toBe(
      "Jean Kabongo Mukendi. Le pouvoir des mots. KMG Bibliothèque, 2026, www.kmgbibliotheque.com/memoire/coupe-geologique-de-la-riviere-dilala-843f94. Accessed 12 Dec. 2026.",
    );
  });

  it("BibTeX : entrée thesis, caractères spéciaux échappés", () => {
    const c = buildCitation("bibtex", { ...memoire, title: "Coûts & bénéfices : 100% local" });
    expect(c.text).toMatch(/^@thesis\{jean2026couts,/);
    expect(c.text).toContain("title = {Coûts \\& bénéfices : 100\\% local}");
    expect(c.text).toContain("type = {Mémoire}");
    expect(c.text).toContain("urldate = {2026-12-12}");
  });

  it("sans auteur : KMG Bibliothèque ; ponctuation finale non doublée", () => {
    const c = buildCitation("apa", { ...memoire, author: "  ", title: "Pourquoi lire ?", category: "livre" });
    expect(c.text.startsWith("KMG Bibliothèque. (2026). Pourquoi lire ? KMG Bibliothèque.")).toBe(true);
  });
});
