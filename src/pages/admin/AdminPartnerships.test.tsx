import { beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";

const h = vi.hoisted(() => ({ rows: [] as unknown[], insert: vi.fn(), update: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => {
  const done = { select: () => ({ single: async () => ({ data: { id: "1" }, error: null }) }) };
  return { supabase: { from: () => ({
    select: () => ({ order: async () => ({ data: h.rows, error: null }) }),
    insert: (r: unknown) => { h.insert(r); return done; },
    update: (r: unknown) => { h.update(r); return { eq: () => done }; },
  }) } };
});
import AdminPartnerships from "./AdminPartnerships";
import { emptyTerms } from "@/lib/partnership";

const show = () => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <MemoryRouter><AdminPartnerships /></MemoryRouter>
  </QueryClientProvider>,
);

describe("administration des partenariats", () => {
  beforeEach(() => { cleanup(); h.rows = []; h.insert.mockClear(); h.update.mockClear(); });

  it("crée un contrat avec la formule choisie", async () => {
    show();
    await screen.findByText(/Aucun contrat pour l'instant/);
    fireEvent.click(screen.getByRole("button", { name: /Nouveau contrat/ }));
    const submit = await screen.findByRole("button", { name: /Enregistrer le contrat/ });
    expect(submit).toBeDisabled();
    fireEvent.change(screen.getByLabelText(/Nom de l'université/), { target: { value: "Université d'Essai" } });
    fireEvent.click(screen.getByRole("button", { name: /Campus/ }));
    fireEvent.click(submit);
    await waitFor(() => expect(h.insert).toHaveBeenCalledTimes(1));
    expect(h.insert.mock.calls[0][0].terms).toMatchObject({ institution_name: "Université d'Essai", offer_name: "Campus", amount: 750, accounts: 150 });
  });

  it("un contrat envoyé n'est plus modifiable et passe à signé après confirmation", async () => {
    h.rows = [{ id: "1", reference: "PART-2026-0001", status: "sent", terms: { ...emptyTerms(), institution_name: "Université d'Essai" } }];
    show();
    fireEvent.click(await screen.findByRole("button", { name: "Marquer signé" }));
    expect(screen.queryByRole("button", { name: /Modifier/ })).toBeNull();
    expect(h.update).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByRole("button", { name: "Oui, il est signé" }));
    await waitFor(() => expect(h.update).toHaveBeenCalledWith({ status: "signed" }));
  });
});
