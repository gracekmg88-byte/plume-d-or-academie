import { describe, expect, it } from "vitest";
import {
  containment, detectLanguage, fingerprint, imageSize, metadataChecks, normalizeTitle, verdictOf,
} from "../../supabase/functions/_shared/submission-check";

const LOREM_FR =
  "La gestion des ressources humaines dans les entreprises minières de Kolwezi est une question centrale pour le développement local. " +
  "Nous analysons dans ce travail les pratiques de recrutement, la formation des agents et la fidélisation du personnel qualifié. " +
  "Les résultats montrent que les entreprises qui investissent dans la formation obtiennent une meilleure performance et une stabilité des équipes. ";

describe("empreintes de texte", () => {
  it("est stable, insensible aux accents, à la casse et à la mise en page", () => {
    const a = fingerprint(LOREM_FR.repeat(20));
    const b = fingerprint(LOREM_FR.toUpperCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ /g, "\n ").repeat(20));
    expect(a.length).toBeGreaterThan(0);
    expect(b).toEqual(a);
    expect(a.every((h) => Number.isSafeInteger(h) && h >= 0)).toBe(true);
  });

  it("repère un texte copié et ignore un texte différent", () => {
    const original = fingerprint(LOREM_FR.repeat(30));
    const copie = fingerprint("Introduction personnelle. " + LOREM_FR.repeat(30) + " Conclusion.");
    const autre = fingerprint(
      "The economics of mobile money in Central Africa has transformed household savings and remittances across rural provinces. ".repeat(30),
    );
    expect(containment(original, copie)).toBeGreaterThan(0.9);
    expect(containment(autre, original)).toBe(0);
    expect(containment([], original)).toBe(0);
  });
});

describe("langue", () => {
  it("détecte le français et l'anglais, et s'abstient sur un texte trop court", () => {
    expect(detectLanguage(LOREM_FR.repeat(5))).toBe("fr");
    expect(detectLanguage("This is the study of the role of the state and of the market in the economy of the region. ".repeat(10))).toBe("en");
    expect(detectLanguage("Bonjour")).toBeNull();
  });
});

describe("dimensions d'image", () => {
  it("lit un en-tête PNG", () => {
    const png = new Uint8Array(32);
    png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const dv = new DataView(png.buffer);
    dv.setUint32(16, 800);
    dv.setUint32(20, 1200);
    expect(imageSize(png)).toEqual({ width: 800, height: 1200 });
  });

  it("lit un en-tête JPEG (segment SOF0)", () => {
    const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x04, 0xb0, 0x03, 0x20, 0x03]);
    expect(imageSize(jpg)).toEqual({ width: 800, height: 1200 });
  });

  it("renvoie null pour un format inconnu", () => {
    expect(imageSize(new Uint8Array([1, 2, 3, 4, 5]))).toBeNull();
  });
});

describe("contrôles de la fiche et verdict", () => {
  const base = {
    category: "livre", declaredPages: 120, realPages: 120, textChars: 120 * 1500,
    summary: "x".repeat(400), keywords: ["a", "b", "c"], authorBio: "Auteur congolais.",
    declaredLanguage: "fr", detectedLanguage: "fr" as const, cover: { width: 1000, height: 1500 }, coverPresent: true,
  };

  it("un dossier complet est vert", () => {
    const checks = metadataChecks(base);
    expect(checks.every((c) => c.level === "ok")).toBe(true);
    expect(verdictOf(checks)).toEqual({ verdict: "ok", score: 100 });
  });

  it("signale les problèmes avec le bon niveau", () => {
    const checks = metadataChecks({
      ...base, realPages: 10, declaredPages: 80, textChars: 100, summary: "court", keywords: [],
      authorBio: "", detectedLanguage: "en", cover: { width: 300, height: 200 },
    });
    const level = (id: string) => checks.find((c) => c.id === id)?.level;
    expect(level("pages_min")).toBe("blocking");
    expect(level("pages_declared")).toBe("warning");
    expect(level("text_layer")).toBe("warning");
    expect(level("summary")).toBe("blocking");
    expect(level("keywords")).toBe("warning");
    expect(level("bio")).toBe("warning");
    expect(level("language")).toBe("warning");
    expect(level("cover")).toBe("warning");
    expect(verdictOf(checks).verdict).toBe("blocking");
  });

  it("un PDF illisible ou sans couverture est bloquant", () => {
    const checks = metadataChecks({ ...base, realPages: null, coverPresent: false, cover: null });
    expect(checks.find((c) => c.id === "pdf")?.level).toBe("blocking");
    expect(checks.find((c) => c.id === "cover")?.level).toBe("blocking");
  });

  it("un article de 6 pages est accepté", () => {
    const checks = metadataChecks({ ...base, category: "article", realPages: 6, declaredPages: 6, textChars: 6 * 3000 });
    expect(checks.find((c) => c.id === "pages_min")?.level).toBe("ok");
  });

  it("normalise les titres pour repérer les doublons", () => {
    expect(normalizeTitle("L'Économie  pour les NULS !")).toBe(normalizeTitle("l economie pour les nuls"));
  });
});
