import { expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const rpc = vi.hoisted(() => vi.fn(async () => ({ data: null, error: null })));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {
  rpc,
  from: () => ({ select: () => ({ eq: () => ({ order: async () => ({ data: [{ id: "p1", amount: 375, received_on: "2026-12-01", method: "Virement", reference: "" }], error: null }) }) }) }),
} }));
import { PartnershipPaymentsDialog } from "./PartnershipPaymentsDialog";
import { emptyTerms, type PartnershipContract } from "@/lib/partnership";

it("enregistre un paiement et un remboursement (montant négatif), virgule acceptée", async () => {
  const contract = { id: "c1", status: "signed", terms: { ...emptyTerms(), institution_name: "Université d'Essai", amount: 750 } } as PartnershipContract;
  render(<QueryClientProvider client={new QueryClient()}><PartnershipPaymentsDialog contract={contract} onClose={() => {}} /></QueryClientProvider>);
  await screen.findByText(/Reçu : 375 USD sur 750 USD/);
  const save = screen.getByRole("button", { name: "Enregistrer" });
  expect(save).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Montant (USD)"), { target: { value: "374,50" } });
  fireEvent.change(screen.getByLabelText("Date"), { target: { value: "2026-12-20" } });
  fireEvent.click(save);
  await waitFor(() => expect(rpc).toHaveBeenCalledWith("admin_partnership_payment_add", expect.objectContaining({ _contract: "c1", _amount: 374.5, _received_on: "2026-12-20" })));
  await waitFor(() => expect(screen.getByLabelText("Montant (USD)")).toHaveValue(""));
  fireEvent.change(screen.getByLabelText("Opération"), { target: { value: "out" } });
  fireEvent.change(screen.getByLabelText("Montant (USD)"), { target: { value: "50" } });
  fireEvent.click(save);
  await waitFor(() => expect(rpc).toHaveBeenLastCalledWith("admin_partnership_payment_add", expect.objectContaining({ _amount: -50 })));
});
