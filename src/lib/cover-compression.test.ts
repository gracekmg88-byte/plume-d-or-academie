import { describe, expect, it } from "vitest";
import { compressedCoverPath, coverDecision, worthReplacing } from "./cover-compression";

const KB = 1024;

describe("coverDecision", () => {
  it("ignore les petites couvertures sans les télécharger", () => {
    expect(coverDecision({ id: "a", url: "u", size: 90 * KB })).toBe("skip-small");
  });
  it("traite une grosse couverture (ex. PNG de 2,2 Mo d'un auteur)", () => {
    expect(coverDecision({ id: "a", url: "u", size: 2170 * KB })).toBe("process");
  });
  it("ne recompresse pas une couverture déjà compressée de taille raisonnable", () => {
    expect(coverDecision({ id: "a", url: "u", size: 241 * KB, already_compressed: true })).toBe("skip-already");
    expect(coverDecision({ id: "a", url: "u", size: null, already_compressed: true })).toBe("skip-already");
  });
  it("reprend une couverture « compressée » restée très lourde", () => {
    expect(coverDecision({ id: "a", url: "u", size: 900 * KB, already_compressed: true })).toBe("process");
  });
  it("taille inconnue (image hors du dossier) : téléchargée pour vérifier", () => {
    expect(coverDecision({ id: "a", url: "u", size: null })).toBe("process");
  });
});

describe("worthReplacing", () => {
  it("remplace seulement si le gain dépasse 15 %", () => {
    expect(worthReplacing(2170 * KB, 97 * KB)).toBe(true);
    expect(worthReplacing(241 * KB, 231 * KB)).toBe(false);
    expect(worthReplacing(200 * KB, 170 * KB)).toBe(true);
  });
});

describe("compressedCoverPath", () => {
  it("donne un nom unique dans covers/", () => {
    expect(compressedCoverPath("abc", "webp", 123)).toBe("covers/compressed_abc_123.webp");
    expect(compressedCoverPath("abc", "", 1)).toBe("covers/compressed_abc_1.webp");
  });
});
