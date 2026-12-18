import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { AuthorProfileForm } from "./AuthorProfileForm";

// jsdom n'a pas ResizeObserver (présent dans tous les navigateurs), utilisé par la case à cocher Radix.
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;

const mutateAsync = vi.fn(async () => undefined);
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/hooks/useAuthorSpace", () => ({
  authorErrorMessage: (e: unknown) => String(e),
  useSaveAuthorProfile: () => ({ isPending: false, mutateAsync }),
}));

const bio = "Enseignant à Kinshasa, j'écris sur le droit et l'éducation depuis dix ans.";
const type = (label: RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe("AuthorProfileForm — nom d'auteur", () => {
  beforeEach(() => mutateAsync.mockClear());

  it("nouvel auteur : un seul champ nom, envoyé comme nom affiché ET vrai nom", async () => {
    render(<AuthorProfileForm submitLabel="Envoyer ma demande" />);
    expect(screen.getByRole("checkbox")).toBeChecked();
    expect(screen.queryByLabelText(/état civil/i)).toBeNull();
    expect(screen.queryByLabelText(/pièce d'identité/)).toBeNull();
    type(/Vos nom et prénom/, "Jean Mukendi");
    type(/Biographie/, bio);
    fireEvent.click(screen.getByRole("button", { name: "Envoyer ma demande" }));
    await waitFor(() => expect(mutateAsync).toHaveBeenCalled());
    expect(mutateAsync).toHaveBeenCalledWith(expect.objectContaining({ pen_name: "Jean Mukendi", legal_name: "Jean Mukendi" }));
  });

  it("pseudonyme : deux champs, le vrai nom est pré-rempli puis envoyé séparément", async () => {
    render(<AuthorProfileForm submitLabel="Envoyer ma demande" />);
    type(/Vos nom et prénom/, "Jean Mukendi");
    fireEvent.click(screen.getByRole("checkbox"));
    expect(screen.getByLabelText(/Votre vrai nom/)).toHaveValue("Jean Mukendi");
    type(/Nom affiché aux lecteurs/, "Plume d'Or");
    type(/Biographie/, bio);
    fireEvent.click(screen.getByRole("button", { name: "Envoyer ma demande" }));
    await waitFor(() => expect(mutateAsync).toHaveBeenCalled());
    expect(mutateAsync).toHaveBeenCalledWith(expect.objectContaining({ pen_name: "Plume d'Or", legal_name: "Jean Mukendi" }));
  });

  it("auteur existant avec pseudonyme : la case est décochée et les deux noms affichés", () => {
    const profile = { id: "p1", pen_name: "Plume d'Or", legal_name: "Jean Mukendi", biography: bio } as never;
    render(<AuthorProfileForm profile={profile} submitLabel="Enregistrer" />);
    expect(screen.getByRole("checkbox")).not.toBeChecked();
    expect(screen.getByLabelText(/Nom affiché aux lecteurs/)).toHaveValue("Plume d'Or");
    expect(screen.getByLabelText(/Votre vrai nom/)).toHaveValue("Jean Mukendi");
  });

  it("auteur existant sous son vrai nom : la case est cochée", () => {
    const profile = { id: "p1", pen_name: "KOT MUNON Grâce", legal_name: "KOT MUNON Grâce", biography: bio } as never;
    render(<AuthorProfileForm profile={profile} submitLabel="Enregistrer" />);
    expect(screen.getByRole("checkbox")).toBeChecked();
    expect(screen.getByLabelText(/Vos nom et prénom/)).toHaveValue("KOT MUNON Grâce");
  });
});
