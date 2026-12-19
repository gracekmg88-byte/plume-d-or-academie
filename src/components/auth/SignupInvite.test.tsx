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

import { ReadingSignupInvite, SignupInviteHost } from "./SignupInvite";
import { FavoriteButton } from "@/components/publications/FavoriteButton";
import { LanguageProvider } from "@/contexts/LanguageContext";
import { finishSignup, isSafeReturnPath, startSignup, takeReturn } from "@/lib/signup-invite";

const wrap = (ui: React.ReactNode) => (
  <QueryClientProvider client={new QueryClient()}><LanguageProvider><MemoryRouter>{ui}</MemoryRouter></LanguageProvider></QueryClientProvider>
);
const events = () => state.rows.filter((r) => r.table === "signup_invite_events").map((r) => `${r.source}:${r.event}`);
const TITLE = "Retrouvez votre page la prochaine fois";

beforeEach(() => {
  Object.assign(state, { user: null, rows: [] });
  localStorage.clear();
  sessionStorage.clear();
});
afterEach(() => { vi.useRealTimers(); window.history.replaceState(null, "", "/"); });

function readPages(pages: number[], wait: number) {
  const view = render(wrap(<ReadingSignupInvite page={0} />));
  for (const p of pages) view.rerender(wrap(<ReadingSignupInvite page={p} />));
  act(() => { vi.advanceTimersByTime(wait); });
  return view;
}

describe("invitation pendant la lecture", () => {
  beforeEach(() => { vi.useFakeTimers(); });

  it("attend 4 pages ET 40 secondes, puis « Plus tard » la fait taire", () => {
    const v = readPages([1, 2, 3, 4], 30_000);
    expect(screen.queryByText(TITLE)).toBeNull();
    act(() => { vi.advanceTimersByTime(11_000); });
    expect(screen.getByText(TITLE)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Plus tard" }));
    expect(screen.queryByText(TITLE)).toBeNull();
    expect(events()).toEqual(["reading:shown", "reading:later"]);
    v.unmount();
    readPages([1, 2, 3, 4], 60_000);
    expect(screen.queryByText(TITLE)).toBeNull();
  });

  it("rien après 3 pages, ni pour une personne connectée", () => {
    readPages([1, 2, 3], 120_000).unmount();
    state.user = { id: "u", created_at: "2026-01-01T00:00:00Z" };
    readPages([1, 2, 3, 4, 5], 120_000);
    expect(screen.queryByText(TITLE)).toBeNull();
    expect(events()).toEqual([]);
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
    expect(takeReturn()).toBe("/memoire/x?q=1&page=12");
    expect(takeReturn()).toBeNull();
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
