import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";

const fiche = vi.hoisted(() => vi.fn());
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { from: () => ({ select: () => ({ eq: () => ({ maybeSingle: fiche }) }) }) },
}));
vi.mock("@/hooks/useAuthorPublications", () => ({
  useAuthorPublications: () => ({
    data: [{ id: "p1", title: "Le point de bascule", author: "Malcolm Gladwell", category: "livre", description: "" }],
    isLoading: false, isSuccess: true, isError: false, refetch: vi.fn(),
  }),
}));
vi.mock("@/components/layout/Layout", () => ({ Layout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/components/publications/PublicationCard", () => ({ PublicationCard: () => null }));
vi.mock("@/components/seo/SEO", () => ({ SEO: ({ noindex }: { noindex?: boolean }) => <i data-testid="seo">{noindex ? "noindex" : "index"}</i> }));

import Auteur from "./Auteur";

const ouvrir = () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={["/auteur/malcolm-gladwell"]}>
        <Routes><Route path="/auteur/:slug" element={<Auteur />} /></Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return client;
};
const etat = (c: QueryClient) => c.getQueryState(["author-profile", "malcolm-gladwell"])?.status;

describe("page auteur : consigne donnée à Google", () => {
  beforeEach(() => fiche.mockReset());

  it("biographie illisible (panne) : jamais de noindex, la page reste affichée", async () => {
    fiche.mockResolvedValue({ data: null, error: { message: "panne" } });
    const client = ouvrir();
    await waitFor(() => expect(etat(client)).not.toBe("pending"));
    await waitFor(() => expect(client.isFetching()).toBe(0));
    expect(screen.getByTestId("seo")).toHaveTextContent(/^index$/);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Malcolm Gladwell");
  });

  it("auteur réellement sans biographie : noindex conservé", async () => {
    fiche.mockResolvedValue({ data: null, error: null });
    ouvrir();
    await waitFor(() => expect(screen.getByTestId("seo")).toHaveTextContent("noindex"));
  });
});
