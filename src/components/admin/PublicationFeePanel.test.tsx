import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { PublicationFeePanel } from "./PublicationFeePanel";
import { RobotRemarksPanel } from "./RobotRemarksPanel";

const m = vi.hoisted(() => ({ request: vi.fn(), settle: vi.fn(), review: vi.fn(), settings: [] as { key: string; value: string }[] }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("@/hooks/useAuthorSpace", () => ({
  authorErrorMessage: String,
  FEE_METHODS: { mobile_money: "Mobile Money", cash: "Espèces" },
  useAdminAuthorSettings: () => ({ data: m.settings }),
  useAdminRequestFee: () => ({ isPending: false, mutateAsync: m.request }),
  useAdminSettleFee: () => ({ isPending: false, mutateAsync: m.settle }),
  useAdminReviewSubmission: () => ({ isPending: false, mutateAsync: m.review }),
}));
vi.mock("@/hooks/usePaymentSettings", () => ({
  usePaymentSettings: () => ({
    isLoading: false,
    settings: {
      payment_mobile_number: "+243 900 000 001", payment_mobile_name: "Nom Mobile", payment_bank_name: "Banque Test",
      payment_bank_account: "0001", payment_bank_beneficiary: "Nom Banque", payment_whatsapp: "+243900000002", payment_amount: "5",
    },
  }),
}));

const sub = (status: string, extra = {}) => ({
  id: "s1", status, title: "Mon livre", reference: "AUT-2026-00007", author_name: "Jean", page_count: 90,
  published_at: null, pdf_path: "a.pdf", admin_note: null, author_profiles: { pen_name: "Jean K." }, ...extra,
}) as never;
const requested = { status: "requested", amount: 45, message: "Montant : 45 USD", requested_at: "2026-12-19T10:00:00Z", email_sent_at: "2026-12-19T10:00:05Z" } as never;

beforeEach(() => { vi.clearAllMocks(); m.settings = []; m.request.mockResolvedValue(undefined); m.settle.mockResolvedValue(undefined); m.review.mockResolvedValue(undefined); });

describe("frais de publication", () => {
  it("calcule le montant selon le volume et envoie le message affiché", async () => {
    m.settings = [{ key: "publication_fee_per_page", value: "0.5" }, { key: "publication_fee_min", value: "10" }];
    render(<PublicationFeePanel sub={sub("submitted")} fee={null} phone="0812345678" realPages={100} onSettled={() => undefined} />);
    fireEvent.click(screen.getByRole("button", { name: /Demander le paiement/ }));
    expect((screen.getByLabelText(/Montant en USD/) as HTMLInputElement).value).toBe("50");
    const text = (screen.getByLabelText("Message pour l'auteur") as HTMLTextAreaElement).value;
    for (const part of ["Bonjour Jean K.", "100 pages", "Montant : 50 USD", "+243 900 000 001", "Banque Test", "+243900000002"]) expect(text).toContain(part);
    fireEvent.click(screen.getByRole("button", { name: /Envoyer à l'auteur/ }));
    await waitFor(() => expect(m.request).toHaveBeenCalledWith({ submissionId: "s1", amount: 50, message: text }));
  });

  it("sans tarif : le montant est à saisir ; un message qui annonce un autre montant est bloqué", () => {
    render(<PublicationFeePanel sub={sub("under_review")} fee={null} phone={null} realPages={null} onSettled={() => undefined} />);
    fireEvent.click(screen.getByRole("button", { name: /Demander le paiement/ }));
    const send = () => screen.getByRole("button", { name: /Envoyer à l'auteur/ }) as HTMLButtonElement;
    expect(send().disabled).toBe(true);
    fireEvent.change(screen.getByLabelText(/Montant en USD/), { target: { value: "25,50" } });
    expect(send().disabled).toBe(false);
    fireEvent.change(screen.getByLabelText("Message pour l'auteur"), { target: { value: "Bonjour, merci de payer. Montant : 20 USD" } });
    expect(send().disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: /Remettre le message/ }));
    expect(send().disabled).toBe(false);
  });

  it("paiement reçu : référence obligatoire, puis proposition de publier", async () => {
    const onSettled = vi.fn();
    render(<PublicationFeePanel sub={sub("approved")} fee={requested} phone="0812345678" realPages={90} onSettled={onSettled} />);
    expect(screen.getByRole("link", { name: /WhatsApp/ }).getAttribute("href")).toContain("https://wa.me/243812345678?text=");
    fireEvent.click(screen.getByRole("button", { name: /Paiement reçu/ }));
    const ok = screen.getByRole("button", { name: /Confirmer le paiement/ }) as HTMLButtonElement;
    expect(ok.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText(/Référence/), { target: { value: "TX1" } });
    fireEvent.click(ok);
    await waitFor(() => expect(onSettled).toHaveBeenCalled());
    expect(m.settle).toHaveBeenCalledWith({ submissionId: "s1", status: "paid", method: "mobile_money", reference: "TX1" });
  });
});

describe("remarques du robot", () => {
  const review = { pdf_path: "a.pdf", checks: [
    { id: "cover", level: "warning", label: "Couverture de petite taille", detail: "400 pixels" },
    { id: "bio", level: "ok", label: "Biographie présente" },
    { id: "pdf", level: "blocking", label: "Le PDF ne peut pas être ouvert" },
  ] } as never;

  it("prépare le message et l'envoie comme demande de corrections", async () => {
    render(<RobotRemarksPanel sub={sub("under_review")} review={review} phone={null} />);
    const text = (screen.getByLabelText("Message pour l'auteur") as HTMLTextAreaElement).value;
    expect(text).toMatch(/obligatoirement :\n- Le PDF[^]*améliorer :\n- Couverture de petite taille : 400 pixels/);
    expect(text).not.toContain("Biographie");
    fireEvent.click(screen.getByRole("button", { name: /Envoyer à l'auteur/ }));
    await waitFor(() => expect(m.review).toHaveBeenCalledWith({ id: "s1", status: "changes_requested", note: text }));
  });

  it("rien à corriger : pas de message ; rapport d'un ancien fichier : envoi bloqué", () => {
    const { container, rerender } = render(<RobotRemarksPanel key="a" sub={sub("submitted")} review={{ pdf_path: "a.pdf", checks: [] } as never} phone={null} />);
    expect(container.innerHTML).toBe("");
    rerender(<RobotRemarksPanel key="b" sub={sub("submitted", { pdf_path: "b.pdf" })} review={review} phone={null} />);
    expect((screen.getByRole("button", { name: /Envoyer à l'auteur/ }) as HTMLButtonElement).disabled).toBe(true);
  });
});
