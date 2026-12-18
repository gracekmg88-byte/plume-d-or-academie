import { describe, it, expect } from "vitest";
import { buildAllNotesText, buildWorkNotesText, notesFileName, workReference } from "./notes-export";

const work = { title: "Engageons-nous", author: "Jean Mukendi", year: 2024, url: "https://www.kmgbibliotheque.com/livre/engageons-nous-a720b9" };

describe("export des notes", () => {
  it("référence de l'ouvrage avec auteur, année et adresse", () => {
    expect(workReference(work)).toBe(
      "Jean Mukendi, Engageons-nous (2024). KMG Bibliothèque. https://www.kmgbibliotheque.com/livre/engageons-nous-a720b9",
    );
    expect(workReference({ title: "Sans auteur" })).toBe("Sans auteur. KMG Bibliothèque.");
  });

  it("signets puis notes triées par page, notes sur plusieurs lignes indentées", () => {
    const text = buildWorkNotesText(work, [
      { kind: "note", page_number: 12, content: "Deuxième idée" },
      { kind: "bookmark", page_number: 40, content: "" },
      { kind: "note", page_number: 3, content: "Première idée\nsuite" },
      { kind: "bookmark", page_number: 5, content: "" },
    ]);
    expect(text).toContain("Signets : p. 5, p. 40");
    expect(text).toContain("Notes (2) :");
    expect(text.indexOf("p. 3 : Première idée")).toBeLessThan(text.indexOf("p. 12 : Deuxième idée"));
    expect(text).toContain("Première idée\n    suite");
  });

  it("ouvrage avec seulement des signets", () => {
    const text = buildWorkNotesText(work, [{ kind: "bookmark", page_number: 2, content: "" }]);
    expect(text).toContain("Signets : p. 2");
    expect(text).toContain("Aucune note.");
  });

  it("export de plusieurs ouvrages avec en-tête daté", () => {
    const text = buildAllNotesText(
      [
        { work, annotations: [{ kind: "note", page_number: 1, content: "A" }] },
        { work: { title: "Autre livre" }, annotations: [{ kind: "note", page_number: 2, content: "B" }] },
      ],
      new Date("2026-12-18T10:00:00Z"),
    );
    expect(text.startsWith("Mes notes — KMG Bibliothèque (export du 18 décembre 2026)")).toBe(true);
    expect(text).toContain("Engageons-nous");
    expect(text).toContain("Autre livre");
  });

  it("nom de fichier sans accents ni caractères spéciaux", () => {
    expect(notesFileName("L'Afrique en 200 proverbes : édition révisée")).toBe("notes-l-afrique-en-200-proverbes-edition-revisee.txt");
    expect(notesFileName("???")).toBe("notes-kmg.txt");
  });
});
