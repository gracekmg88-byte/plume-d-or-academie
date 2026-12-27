import { beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const h = vi.hoisted(() => ({ rows: [] as unknown[], rpc: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {
  rpc: h.rpc,
  from: () => ({ select: () => ({ eq: () => ({ order: () => ({ range: async () => ({ data: h.rows, error: null }) }) }) }) }),
} }));
import { PartnershipAccountsDialog } from "./PartnershipAccountsDialog";
import { emptyTerms, type PartnershipContract } from "@/lib/partnership";

const contract = { id: "c1", reference: "PART-2026-0001", status: "signed", terms: { ...emptyTerms(), institution_name: "Université d'Essai", accounts: 3 } } as PartnershipContract;
const show = () => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <PartnershipAccountsDialog contract={contract} onClose={() => {}} />
  </QueryClientProvider>,
);
const paste = (v: string) => fireEvent.change(screen.getByLabelText(/Ajouter une liste/), { target: { value: v } });

describe("comptes Premium d'un partenariat", () => {
  beforeEach(() => {
    cleanup();
    h.rpc.mockReset().mockResolvedValue({ data: { added: 1, activated: 0 }, error: null });
    h.rows = [{ id: "b1", email: "deja@x.cd", full_name: "Déjà Là", subscription_id: null, subscriptions: null }];
  });

  it("n'envoie que les nouvelles personnes", async () => {
    show();
    await screen.findByText("Déjà Là");
    paste("Déjà Là;deja@x.cd\nAna;ana@x.cd");
    fireEvent.click(screen.getByRole("button", { name: /Ouvrir 1 compte/ }));
    await waitFor(() => expect(h.rpc).toHaveBeenCalledWith("admin_partnership_add", { _contract: "c1", _people: [{ email: "ana@x.cd", name: "Ana" }] }));
  });
  it("bloque une liste plus longue que le contrat", async () => {
    show();
    await screen.findByText("Déjà Là");
    paste("a@x.cd\nb@x.cd\nc@x.cd");
    expect(screen.getByRole("button", { name: /Ouvrir 3 comptes/ })).toBeDisabled();
    expect(screen.getByText(/Il reste 2 compte/)).toBeInTheDocument();
  });
  it("retire une personne seulement après confirmation", async () => {
    show();
    fireEvent.click(await screen.findByRole("button", { name: "Retirer deja@x.cd" }));
    expect(h.rpc).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Retirer l'accès" }));
    await waitFor(() => expect(h.rpc).toHaveBeenCalledWith("admin_partnership_remove", { _beneficiary: "b1" }));
  });
});
