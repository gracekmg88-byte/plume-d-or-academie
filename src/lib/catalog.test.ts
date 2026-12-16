import { describe, expect, it } from "vitest";
import { buildCitation } from "./citation";
import { catalogIsbn, catalogYear, DEWEY_DIVISIONS, deweyText, isValidIsbn, parseKeywords } from "./catalog";
import { publicationSeo, renderSeoHtml } from "../seo/pageSeo";

const accessed = new Date(2026, 11, 16);
const memoire = {
  title: "La vie scolaire",
  author: "Jean Walker Scalaire",
  category: "memoire",
  createdAt: "2026-11-04T10:00:00Z",
  url: "https://www.kmgbibliotheque.com/memoire/la-vie-scolaire-843f94",
  publicationNumber: "KMG-MEM-2026-001",
  accessed,
  catalog: {
    language: "fr",
    keywords: ["éducation", "Kinshasa"],
    dewey_class: "370",
    publication_year: 2024,
    institution: "Université de Kinshasa",
    supervisor: "Prof. Jean Mbuyi",
    publication_place: "Kinshasa",
  },
  abstract: "Étude de la vie scolaire.",
};

describe("Catalogage", () => {
  it("mots-clés : séparateurs, espaces, doublons sans tenir compte des majuscules", () => {
    expect(parseKeywords(" éducation ,Kinshasa;  ÉDUCATION\nécole   primaire ,, ")).toEqual(["éducation", "Kinshasa", "école primaire"]);
    expect(parseKeywords(Array.from({ length: 40 }, (_, i) => `m${i}`).join(","))).toHaveLength(30);
  });

  it("Dewey : 99 divisions à 3 chiffres, uniques ; libellé « 370 Éducation »", () => {
    expect(DEWEY_DIVISIONS).toHaveLength(99);
    expect(new Set(DEWEY_DIVISIONS.map((d) => d.code)).size).toBe(99);
    expect(DEWEY_DIVISIONS.every((d) => /^\d{3}$/.test(d.code))).toBe(true);
    expect(deweyText("370")).toBe("370 Éducation");
    expect(deweyText("999")).toBeNull();
  });

  it("ISBN : clé de contrôle ISBN-10 et ISBN-13", () => {
    expect(isValidIsbn("978-2-07-036024-6")).toBe(true);
    expect(isValidIsbn("978-2-07-036024-5")).toBe(false);
    expect(isValidIsbn("2-07-036024-5")).toBe(true);
    expect(isValidIsbn("2-07-036024-8")).toBe(false);
    expect(isValidIsbn("0-8044-2957-X")).toBe(true);
    expect(isValidIsbn("12345")).toBe(false);
  });

  it("année : saisie, sinon année de mise en ligne ; ISBN : champ, sinon description", () => {
    expect(catalogYear({ publication_year: 2019, created_at: "2026-01-01T00:00:00Z" })).toBe(2019);
    expect(catalogYear({ created_at: "2026-01-01T00:00:00Z" })).toBe(2026);
    expect(catalogIsbn({ description: "Roman. ISBN : 978-2-07-036024-5" })).toBe("978-2-07-036024-5");
    expect(catalogIsbn({ isbn: "2-07-036024-8", description: "ISBN 978-2-07-036024-5" })).toBe("2-07-036024-8");
  });
});

describe("Notices", () => {
  it("APA 7 avec catalogage : année de soutenance, type et université", () => {
    expect(buildCitation("apa", memoire).text).toBe(
      "Jean Walker Scalaire. (2024). La vie scolaire [Mémoire, Université de Kinshasa]. KMG Bibliothèque. https://www.kmgbibliotheque.com/memoire/la-vie-scolaire-843f94",
    );
  });

  it("RIS : type THES, mots-clés, Dewey, directeur, fin de notice", () => {
    const ris = buildCitation("ris", memoire).text.split("\n");
    expect(ris[0]).toBe("TY  - THES");
    expect(ris).toContain("PY  - 2024");
    expect(ris).toContain("PB  - Université de Kinshasa");
    expect(ris).toContain("A3  - Prof. Jean Mbuyi");
    expect(ris).toContain("KW  - éducation");
    expect(ris).toContain("KW  - 370 Éducation");
    expect(ris).toContain("LA  - Français");
    expect(ris[ris.length - 1]).toBe("ER  -");
  });

  it("Dublin Core XML : éléments échappés, type masterThesis", () => {
    const xml = buildCitation("dc", { ...memoire, title: "Coûts & bénéfices <2024>" }).text;
    expect(xml).toContain("<dc:title>Coûts &amp; bénéfices &lt;2024&gt;</dc:title>");
    expect(xml).toContain("<dc:type>info:eu-repo/semantics/masterThesis</dc:type>");
    expect(xml).toContain("<dc:subject>370 Éducation</dc:subject>");
    expect(xml).toContain("<dc:contributor>Prof. Jean Mbuyi</dc:contributor>");
    expect(xml).toContain("<dc:language>fr</dc:language>");
  });
});

describe("Référencement académique de la fiche", () => {
  const pub = {
    id: "843f94aa-0000-4000-8000-000000000000",
    title: "La vie scolaire",
    author: "Jean Walker Scalaire",
    description: "Présentation.",
    summary: "Résumé.",
    category: "memoire",
    cover_image_url: null,
    publication_number: "KMG-MEM-2026-001",
    created_at: "2026-11-04T10:00:00Z",
    access_level: "free",
    file_url: "https://example.supabase.co/storage/v1/object/public/publications/files/a.pdf",
    allow_download: true,
    ...memoire.catalog,
  };

  it("balises Google Scholar et Dublin Core dans la page servie", () => {
    const html = renderSeoHtml("<html><head><title>x</title></head><body><div id=\"root\"></div></body></html>", publicationSeo(pub));
    expect(html).toContain('name="citation_title" content="La vie scolaire"');
    expect(html).toContain('name="citation_author" content="Jean Walker Scalaire"');
    expect(html).toContain('name="citation_publication_date" content="2024"');
    expect(html).toContain('name="citation_online_date" content="2026/11/04"');
    expect(html).toContain('name="citation_dissertation_institution" content="Université de Kinshasa"');
    expect(html).toContain('name="citation_keywords" content="éducation; Kinshasa"');
    expect(html).toContain('name="citation_pdf_url"');
    expect(html).toContain('name="DC.subject" content="370 Éducation"');
    expect(html).toContain('rel="schema.DC"');
    expect(html).toContain("<dt>Discipline (Dewey)</dt><dd>370 Éducation</dd>");
    expect(html.indexOf("citation_title")).toBeLessThan(html.indexOf("</head>"));
  });

  it("PDF jamais annoncé pour un livre Premium ou non téléchargeable", () => {
    for (const p of [{ ...pub, access_level: "premium" }, { ...pub, allow_download: false }]) {
      const html = renderSeoHtml("<html><head><title>x</title></head><body></body></html>", publicationSeo(p));
      expect(html).not.toContain("citation_pdf_url");
    }
  });
});
