import { describe, expect, it } from "vitest";
import { importedAssets, isChunkLoadError } from "./chunk-repair";

describe("réparation des morceaux de l'application", () => {
  it("reconnaît les erreurs de chargement de module", () => {
    expect(isChunkLoadError(new TypeError("Failed to fetch dynamically imported module: https://x/assets/a.js"))).toBe(true);
    expect(isChunkLoadError(new Error("Importing a module script failed."))).toBe(true);
    expect(isChunkLoadError(new Error("autre"))).toBe(false);
  });
  it("liste les fichiers importés par un module", () => {
    const code = 'import{a}from"./index-AB.js";import{b as c}from "./useX-1.js";const d=()=>import("./Page-2.js");';
    expect(importedAssets(code, "https://site.test/assets/V-9.js")).toEqual([
      "https://site.test/assets/index-AB.js",
      "https://site.test/assets/useX-1.js",
      "https://site.test/assets/Page-2.js",
    ]);
  });
});
