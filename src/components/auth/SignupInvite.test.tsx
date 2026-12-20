import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Link, MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ user: null as null | { id: string; created_at: string }, rows: [] as Record<string, unknown>[] }));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: state.user, authReady: true }) }));
vi.mock("@/components/auth/GoogleSignInButton", () => ({ GoogleSignInButton: () => <button>Google</button> }));
vi.mock("@/hooks/useFavorites", () => ({ useFavoriteIds: () => ({ favoriteIds: [] }), useToggleFavorite: () => ({ mutate: vi.fn(), isPending: false }) }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { from: (table: string) => ({ insert: async (row: Record<string, unknown>) => { state.rows.push({ table, ...row }); return { error: null }; } }) },
}));

import { SignupInviteHost } from "./SignupInvite";
import { ReadingGate } from "./ReadingGate";
import { FavoriteButton } from "@/components/publications/FavoriteButton";
import { LanguageProvider } from "@/contexts/LanguageContext";
import { finishSignup, isSafeReturnPath, rememberReturn, startSignup, takeReturn } from "@/lib/signup-invite";

const wrap = (ui: React.ReactNode) => (
  <QueryClientProvider client={new QueryClient()}><LanguageProvider><MemoryRouter>{ui}</MemoryRouter></LanguageProvider></QueryClientProvider>
);
const events = () => state.rows.filter((r) => r.table === "signup_invite_events").map((r) => `${r.source}:${r.event}`);

beforeEach(() => {
  Object.assign(state, { user: null, rows: [] });
  localStorage.clear();
  sessionStorage.clear();
});
afterEach(() => { vi.useRealTimers(); window.history.replaceState(null, "", "/"); });

describe("lecture réservée aux personnes connectées", () => {
  const Gate = ({ pages }: { pages?: number }) => (
    <Routes>
      <Route path="/" element={<Link to="/livre">Ouvrir</Link>} />
      <Route path="/livre" element={<ReadingGate previewPages={pages} />} />
      <Route path="/auth" element={<p>Connexion</p>} />
    </Routes>
  );

  it("document touché sur le site : la fenêtre s'ouvre une fois, puis l'encadré reste", async () => {
    render(wrap(<Gate />));
    fireEvent.click(screen.getByText("Ouvrir"));
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("Connectez-vous pour lire ce document");
    expect(screen.getAllByText("Google")).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Voir d'abord la présentation" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    fireEvent.click(screen.getByRole("button", { name: "J'ai déjà un compte" }));
    expect(screen.getByText("Connexion")).toBeInTheDocument();
    expect(events()).toEqual(["reading:shown", "reading:email"]);
  });

  it("arrivée directe (Google, lien partagé) : pas de fenêtre ; ouvrage réservé : pages offertes annoncées", async () => {
    vi.useFakeTimers();
    render(<QueryClientProvider client={new QueryClient()}><LanguageProvider><MemoryRouter initialEntries={["/livre"]}><Gate pages={10} /></MemoryRouter></LanguageProvider></QueryClientProvider>);
    act(() => { vi.advanceTimersByTime(5000); });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByText(/les 10 premières pages/)).toBeInTheDocument();
  });
});

describe("favori d'un visiteur", () => {
  it("la fenêtre s'ouvre sans quitter la page, puis le livre rejoint les favoris à la connexion", async () => {
    const ui = (
      <>
        <Routes>
          <Route path="/" element={<Link to="/livre"><FavoriteButton publicationId="p1" /></Link>} />
          <Route path="/livre" element={<p>Fiche</p>} />
        </Routes>
        <SignupInviteHost />
      </>
    );
    const view = render(wrap(ui));
    fireEvent.click(screen.getByRole("button", { name: "Ajouter aux favoris" }));
    await screen.findByText("Gardez ce livre dans vos favoris");
    fireEvent.click(screen.getByRole("button", { name: "Google" }));
    expect(screen.queryByText("Fiche")).toBeNull();
    state.user = { id: "u1", created_at: new Date().toISOString() };
    view.rerender(wrap(ui));
    await waitFor(() => expect(state.rows).toContainEqual({ table: "favorites", user_id: "u1", publication_id: "p1" }));
    expect(events()).toEqual(["favorite:shown", "favorite:google", "favorite:created"]);
    expect(screen.queryByText("Gardez ce livre dans vos favoris")).toBeNull();
  });
});

describe("retour après la connexion", () => {
  it("ramène à la page du livre, une seule fois", () => {
    window.history.replaceState(null, "", "/memoire/x?q=1");
    startSignup("reading", "email", 12);
    expect(takeReturn()).toEqual({ path: "/memoire/x?q=1&page=12", back: false });
    expect(takeReturn()).toBeNull();
  });
  it("revient en arrière si la page quittée est juste avant la connexion", () => {
    window.history.replaceState({ idx: 3 }, "", "/bibliotheque?q=droit");
    rememberReturn();
    window.history.replaceState({ idx: 4 }, "", "/auth");
    rememberReturn(); // la page de connexion n'est jamais retenue
    expect(takeReturn()).toEqual({ path: "/bibliotheque?q=droit", back: true });
  });
  it("refuse les adresses externes et la page de connexion", () => {
    expect(["//mal.com", "https://mal.com", "/\\mal.com", "/auth?x", "/admin", null].some(isSafeReturnPath)).toBe(false);
    expect(isSafeReturnPath("/livre/a")).toBe(true);
  });
  it("distingue nouveau compte, compte existant et connexion sans rapport", () => {
    expect(finishSignup({ created_at: new Date().toISOString() })).toBeNull();
    startSignup("note", "google");
    expect(finishSignup({ created_at: "2026-01-01T00:00:00Z" })).toBe("login");
    startSignup("note", "google");
    expect(finishSignup({ created_at: new Date().toISOString() })).toBe("created");
  });
});
