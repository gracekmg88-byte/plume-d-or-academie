import { describe, expect, it } from "vitest";
import { decodeList, parseBeneficiaries } from "./beneficiary-list";

describe("liste des bénéficiaires", () => {
  it("lit Excel, CSV, e-mail et adresses seules", () => {
    const r = parseBeneficiaries("N°\tNom\tE-mail\n1\tÉlise Mbuyi\tElise@Exemple.cd\n\"Kalala, Jean\";jean@exemple.cd\nAna Ilunga <ana@exemple.cd>\nseul@exemple.cd\n");
    expect(r.people).toEqual([
      { email: "elise@exemple.cd", name: "Élise Mbuyi" }, { email: "jean@exemple.cd", name: "Kalala Jean" },
      { email: "ana@exemple.cd", name: "Ana Ilunga" }, { email: "seul@exemple.cd", name: "" },
    ]);
    expect(r.rejected).toEqual([]);
  });
  it("sépare plusieurs adresses, compte les doublons et signale les lignes sans adresse", () => {
    const r = parseBeneficiaries("a@x.cd, b@x.cd; A@x.cd\nPaul sans adresse\npaul@");
    expect(r.people.map((p) => p.email)).toEqual(["a@x.cd", "b@x.cd"]);
    expect(r.duplicates).toBe(1);
    expect(r.rejected).toEqual(["Paul sans adresse", "paul@"]);
  });
  it("décode un CSV Excel en Windows-1252", () => {
    expect(decodeList(new Uint8Array([0xc9, 0x6c, 0x69, 0x73, 0x65]).buffer)).toBe("Élise");
    expect(decodeList(new TextEncoder().encode("Élise").buffer as ArrayBuffer)).toBe("Élise");
  });
});
