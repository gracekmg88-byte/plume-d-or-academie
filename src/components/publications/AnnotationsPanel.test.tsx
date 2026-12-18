import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { AnnotationsPanel } from "./AnnotationsPanel";
import { LanguageProvider } from "@/contexts/LanguageContext";

const del = vi.fn(async () => undefined);
const add = vi.fn(async () => undefined);
let user: { id: string } | null = { id: "u1" };

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user }) }));
vi.mock("@/lib/notes-share", () => ({ canDownloadTextFile: () => true, copyText: vi.fn(async () => true), downloadTextFile: vi.fn() }));

const note = (id: string, page: number, content: string) => ({
  id, user_id: "u1", publication_id: "p1", page_number: page, content, color: "#FDE047", kind: "note",
  created_at: "2026-12-01T00:00:00Z", updated_at: "2026-12-01T00:00:00Z",
});
const notes = [note("n1", 3, "Idée page 3"), note("n2", 8, "Idée page 8")];
const bookmarks = [{ ...note("b1", 8, ""), kind: "bookmark" }];

vi.mock("@/hooks/useAnnotations", () => ({
  NOTE_MAX_LENGTH: 5000,
  useAnnotations: () => ({
    notes, bookmarks, all: [...notes, ...bookmarks],
    getPageAnnotations: (p: number) => notes.filter((n) => n.page_number === p),
    addAnnotation: { isPending: false, mutateAsync: add },
    updateAnnotation: { isPending: false, mutateAsync: vi.fn() },
    deleteAnnotation: { isPending: false, mutateAsync: del },
  }),
}));

const renderPanel = (props: Partial<Parameters<typeof AnnotationsPanel>[0]> = {}) =>
  render(
    <LanguageProvider>
      <MemoryRouter>
        <AnnotationsPanel publicationId="p1" currentPage={3} work={{ title: "Livre" }} {...props} />
      </MemoryRouter>
    </LanguageProvider>,
  );

describe("AnnotationsPanel", () => {
  beforeEach(() => { del.mockClear(); add.mockClear(); user = { id: "u1" }; });

  it("visiteur : invitation à se connecter", () => {
    user = null;
    renderPanel();
    expect(screen.getByText("Se connecter pour annoter")).toBeInTheDocument();
  });

  it("boutons Modifier / Supprimer toujours visibles, suppression après confirmation seulement", async () => {
    renderPanel();
    expect(screen.getByText("Idée page 3")).toBeInTheDocument();
    expect(screen.queryByText("Idée page 8")).toBeNull();
    const delButton = screen.getByRole("button", { name: "Supprimer" });
    expect(delButton.closest("[class*='opacity-0']")).toBeNull();
    fireEvent.click(delButton);
    expect(del).not.toHaveBeenCalled();
    expect(screen.getByText("Supprimer cette note ?")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Oui, supprimer" }));
    await waitFor(() => expect(del).toHaveBeenCalledWith("n1"));
  });

  it("signets et notes de tout l'ouvrage mènent à la bonne page", () => {
    const go = vi.fn();
    renderPanel({ onGoToPage: go });
    fireEvent.click(screen.getByRole("button", { name: "p. 8" }));
    expect(go).toHaveBeenCalledWith(8);
    fireEvent.click(screen.getByRole("tab", { name: "Tout l'ouvrage (2)" }));
    expect(screen.getByText("Idée page 8")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Page 8 →" }));
    expect(go).toHaveBeenLastCalledWith(8);
  });

  it("ajoute une note sur la page affichée", async () => {
    renderPanel({ currentPage: 5 });
    fireEvent.change(screen.getByPlaceholderText("Votre note pour la page 5…"), { target: { value: "Nouvelle" } });
    fireEvent.click(screen.getByRole("button", { name: /Ajouter/ }));
    await waitFor(() => expect(add).toHaveBeenCalledWith({ pageNumber: 5, content: "Nouvelle", color: "#FDE047" }));
  });
});
