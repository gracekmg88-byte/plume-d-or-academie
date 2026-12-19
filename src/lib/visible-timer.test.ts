import { expect, it } from "vitest";
import { authorPhone, whatsappLink } from "./author-messages";
import { createVisibleTimer } from "./visible-timer";
import { buildPaymentEmail } from "../../supabase/functions/_shared/author-receipt";

it("le temps de lecture ne compte que lorsque la page est visible", () => {
  let t = 0;
  const timer = createVisibleTimer(true, () => t);
  t = 40_000; timer.setVisible(false);
  t = 900_000; expect(timer.seconds()).toBe(40);
  timer.setVisible(true);
  t = 920_000; expect(timer.seconds()).toBe(60);
});

it("e-mail des frais : montant, message recopié et HTML échappé", () => {
  const m = buildPaymentEmail({ title: "Mon <b>livre</b>", reference: "AUT-1", amount: 25.5, message: "Bonjour <script>\nMontant : 25,50 USD", siteUrl: "https://x.test/" });
  expect(m.subject).toContain("AUT-1");
  expect(m.html).toContain("25,50 USD");
  expect(m.html).not.toContain("<script>");
  expect(m.text).toContain("https://x.test/espace-auteur");
});

it("numéro WhatsApp : complété pour la RDC seulement", () => {
  expect(whatsappLink(authorPhone("825932544", "Rdcongo"), "a")).toBe("https://wa.me/243825932544?text=a");
  expect(authorPhone("243 825 932 544", null)).toBe("+243825932544");
  expect(authorPhone("0825932544", "RDC")).toBe("0825932544");
  expect(whatsappLink(authorPhone("925932544", "Angola"), "a")).toBeNull();
  expect(whatsappLink(authorPhone("925932544", "Congo-Brazzaville"), "a")).toBeNull();
});
