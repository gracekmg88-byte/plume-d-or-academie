import { describe, expect, it } from "vitest";
import {
  hasContact, normalizePhone, profileChecks, sameName,
} from "../../supabase/functions/_shared/profile-check";
import { verdictOf } from "../../supabase/functions/_shared/submission-check";

const good = {
  pen_name: "Grâce Kot",
  legal_name: "KOT MUNON Grâce",
  biography:
    "Auteure congolaise, directrice générale de KMG Multi Services. Elle écrit sur la vie spirituelle, la psychologie et " +
    "le développement personnel. Publications : La célébrité est un piège (2026), La voix qui relève (2025).",
  phone: "+243 812 345 678",
  country: "RDC",
  city: "Lubumbashi",
  emailConfirmed: true,
};

describe("téléphone", () => {
  it("accepte les formats congolais et internationaux", () => {
    expect(normalizePhone("0812345678")).toBe("+243812345678");
    expect(normalizePhone("+243 81 234 5678")).toBe("+243812345678");
    expect(normalizePhone("00243-812-345-678")).toBe("+243812345678");
    expect(normalizePhone("+33 6 12 34 56 78")).toBe("+33612345678");
  });
  it("refuse les numéros invalides", () => {
    expect(normalizePhone("12345")).toBeNull();
    expect(normalizePhone("+243 81 234")).toBeNull();
    expect(normalizePhone("abc")).toBeNull();
    expect(normalizePhone("")).toBeNull();
  });
});

describe("coordonnées dans un texte", () => {
  it("repère liens, e-mails et numéros, mais pas les années", () => {
    expect(hasContact("Voir www.monsite.cd")).toBe(true);
    expect(hasContact("Écrivez à auteur@mail.com")).toBe(true);
    expect(hasContact("Appelez le 0812 345 678")).toBe(true);
    expect(hasContact("Enseignant de 2015-2020 à Lubumbashi, 120 pages publiées en 2024")).toBe(false);
  });
});

describe("noms", () => {
  it("compare les noms sans tenir compte de l'ordre, des accents ni de la casse", () => {
    expect(sameName("KOT MUNON Grâce", "grace kot munon")).toBe(true);
    expect(sameName("Rick Warren", "Rick  WARREN")).toBe(true);
    expect(sameName("Rick Warren", "Rick Warrens")).toBe(false);
    expect(sameName("", "")).toBe(false);
  });
});

describe("contrôles du profil", () => {
  it("un profil complet est vert", () => {
    const checks = profileChecks(good);
    expect(checks.every((c) => c.level === "ok")).toBe(true);
    expect(verdictOf(checks).verdict).toBe("ok");
  });

  it("signale chaque problème avec le bon niveau", () => {
    const checks = profileChecks({
      pen_name: "www.promo.com", legal_name: "Jean123", biography: "Court. Appelez 0812345678 pour plus",
      phone: "123", country: "", city: null, emailConfirmed: false,
    });
    const level = (id: string) => checks.find((c) => c.id === id)?.level;
    expect(level("pen_name")).toBe("blocking");
    expect(level("legal_name")).toBe("blocking");
    expect(level("bio")).toBe("warning");
    expect(level("bio_contact")).toBe("warning");
    expect(level("phone")).toBe("warning");
    expect(level("place")).toBe("warning");
    expect(level("email")).toBe("warning");
    expect(verdictOf(checks).verdict).toBe("blocking");
  });

  it("un nom complet d'un seul mot est à compléter, sans bloquer", () => {
    const checks = profileChecks({ ...good, legal_name: "Grâce" });
    expect(checks.find((c) => c.id === "legal_name")?.level).toBe("warning");
  });

  it("accepte les parenthèses dans le nom complet", () => {
    const checks = profileChecks({ ...good, legal_name: "Kasereka Musongya Samuel (marié)" });
    expect(checks.find((c) => c.id === "legal_name")?.level).toBe("ok");
  });

  it("une biographie absente est bloquante", () => {
    const checks = profileChecks({ ...good, biography: "" });
    expect(checks.find((c) => c.id === "bio")?.level).toBe("blocking");
  });
});
