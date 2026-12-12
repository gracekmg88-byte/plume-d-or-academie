import { describe, expect, it } from "vitest";
import { buildReceiptEmail } from "../../supabase/functions/_shared/author-receipt";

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
