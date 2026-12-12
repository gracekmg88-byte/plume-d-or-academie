import { describe, expect, it } from "vitest";
import { buildDecisionEmail, buildReceiptEmail, DECISION_KINDS } from "../../supabase/functions/_shared/author-receipt";

const base = { name: "Jean K.", title: "Mon livre", reference: "OUV-2026-00007", version: 1, siteUrl: "https://www.kmgbibliotheque.com/" };

describe("e-mail de bonne réception (Espace Auteur)", () => {
  it("première soumission : objet, référence, vérification en cours, lien", () => {
    const m = buildReceiptEmail(base);
    expect(m.subject).toBe("Nous avons bien reçu votre ouvrage « Mon livre » (OUV-2026-00007)");
    expect(m.html).toContain("Bonjour Jean K.,");
    expect(m.html).toContain("en cours de vérification");
    expect(m.html).toContain("OUV-2026-00007");
    expect(m.html).toContain('href="https://www.kmgbibliotheque.com/espace-auteur"');
    expect(m.text).toContain("Notre équipe est en train de le vérifier");
  });

  it("nouvelle version après corrections", () => {
    const m = buildReceiptEmail({ ...base, version: 3 });
    expect(m.subject).toBe("Nouvelle version bien reçue : « Mon livre » (OUV-2026-00007)");
    expect(m.html).toContain("la version 3 de votre ouvrage");
  });

  it("échappe le HTML et garde l'objet sur une ligne", () => {
    const m = buildReceiptEmail({ ...base, name: null, title: '<script>x</script>\r\nBcc: a@b.c' });
    expect(m.html).not.toContain("<script>");
    expect(m.html).toContain("&lt;script&gt;");
    expect(m.subject).not.toMatch(/[\r\n]/);
    expect(m.html).toContain("Bonjour,");
  });
});

describe("e-mails de décision (Espace Auteur)", () => {
  const d = { name: "Jean K.", title: "Mon livre", reference: "AUT-2026-00007", siteUrl: "https://www.kmgbibliotheque.com" };

  it("corrections demandées : la note de l'équipe est recopiée", () => {
    const m = buildDecisionEmail({ ...d, kind: "changes_requested", note: "Page 12 : figure illisible.\nAjouter la bibliographie." });
    expect(m.subject).toBe("Corrections demandées : « Mon livre » (AUT-2026-00007)");
    expect(m.html).toContain("Corrections à apporter");
    expect(m.html).toContain("Page 12 : figure illisible.");
    expect(m.text).toContain("Ajouter la bibliographie.");
  });

  it("refus : motif affiché ; approuvé sans note : pas de bloc vide", () => {
    expect(buildDecisionEmail({ ...d, kind: "rejected", note: "Plagiat constaté." }).html).toContain("Plagiat constaté.");
    const ok = buildDecisionEmail({ ...d, kind: "approved", note: null });
    expect(ok.subject).toBe("Ouvrage approuvé : « Mon livre » (AUT-2026-00007)");
    expect(ok.html).not.toContain("Message de l'équipe");
  });

  it("publié et vérification : pas de note, lien vers l'Espace Auteur", () => {
    const p = buildDecisionEmail({ ...d, kind: "published", note: "ne doit pas apparaître" });
    expect(p.subject).toBe("Votre ouvrage est en ligne : « Mon livre » (AUT-2026-00007)");
    expect(p.html).not.toContain("ne doit pas apparaître");
    expect(p.html).toContain('href="https://www.kmgbibliotheque.com/espace-auteur"');
  });

  it("compte auteur validé : pas de bloc ouvrage", () => {
    const m = buildDecisionEmail({ kind: "profile_approved", name: "Jean K.", siteUrl: d.siteUrl });
    expect(m.subject).toBe("Votre compte auteur KMG est validé");
    expect(m.html).not.toContain("Numéro de référence");
  });

  it("chaque type produit un objet sur une ligne et du HTML échappé", () => {
    for (const kind of DECISION_KINDS) {
      const m = buildDecisionEmail({ ...d, kind, title: "<b>x</b>\nY", note: "<i>n</i>" });
      expect(m.subject).not.toMatch(/[\r\n]/);
      expect(m.html).not.toContain("<b>x</b>");
      expect(m.html).not.toContain("<i>n</i>");
    }
  });
});
