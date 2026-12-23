import { describe, expect, it } from "vitest";
import { deviceOf, isCountedPath, referrerHostOf } from "./site-visits";
import { countryLabel, pageLabel } from "@/pages/admin/AdminVisitors";

describe("compteur de visites", () => {
  it("ne compte pas l'administration", () => {
    expect(isCountedPath("/admin/dashboard")).toBe(false);
    expect(isCountedPath("/admin")).toBe(false);
    expect(isCountedPath("/bibliotheque")).toBe(true);
    expect(isCountedPath("/livre/thomas-sankara-ebab54")).toBe(true);
    expect(isCountedPath("/administration-publique")).toBe(true);
  });

  it("reconnaît le type d'appareil", () => {
    expect(deviceOf("Mozilla/5.0 (Linux; Android 13; SM-A145F) Mobile Safari", 400)).toBe("mobile");
    expect(deviceOf("Mozilla/5.0 (Linux; Android 13; SM-X200) Safari", 1000)).toBe("tablet");
    expect(deviceOf("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)", 390)).toBe("mobile");
    expect(deviceOf("Mozilla/5.0 (Windows NT 10.0; Win64; x64)", 1366)).toBe("desktop");
  });

  it("garde seulement le site d'origine, jamais le site lui-même", () => {
    const own = "www.kmgbibliotheque.com";
    expect(referrerHostOf("https://www.google.com/search?q=kmg", own)).toBe("google.com");
    expect(referrerHostOf("https://l.facebook.com/l.php?u=x", own)).toBe("facebook.com");
    expect(referrerHostOf("https://m.facebook.com/", own)).toBe("facebook.com");
    expect(referrerHostOf("https://kmgbibliotheque.com/bibliotheque", own)).toBeNull();
    expect(referrerHostOf("", own)).toBeNull();
    expect(referrerHostOf("pas une adresse", own)).toBeNull();
  });

  it("affiche des noms lisibles", () => {
    expect(pageLabel("/", null)).toBe("Accueil");
    expect(pageLabel("/livre/x-ebab54", "Thomas Sankara  ")).toBe("Thomas Sankara");
    expect(pageLabel("/auteur/gary-chapman", null)).toBe("Auteur : gary chapman");
    expect(countryLabel("CD")).toMatch(/Congo/);
    expect(countryLabel(null)).toBe("Inconnu");
  });
});
