import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { SubmissionEditor } from "./SubmissionEditor";

vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: { id: "u1" } }) }));
vi.mock("@/components/ui/scroll-area", () => ({
  ScrollArea: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/hooks/useSubmissionReview", () => ({
  useLatestSubmissionReview: () => ({ data: null }),
  useRunSubmissionReview: () => ({ isPending: false, mutate: vi.fn(), mutateAsync: vi.fn() }),
}));
vi.mock("@/hooks/useAuthorSpace", () => {
  const idle = { isPending: false, mutateAsync: vi.fn() };
  return {
    authorErrorMessage: (e: unknown) => String(e),
    MAX_COVER_BYTES: 5_000_000,
    MAX_PDF_BYTES: 50_000_000,
    openSubmissionFile: vi.fn(),
    signedSubmissionUrl: vi.fn(() => new Promise(() => undefined)),
    uploadSubmissionFile: vi.fn(),
    SUBMISSION_STATUS: { draft: { label: "Brouillon" }, changes_requested: { label: "Corrections" } },
    useActiveContract: () => ({ data: { id: "c1", title: "Contrat", version: "1.0", body: "Texte" }, isLoading: false }),
    useSaveSubmission: () => idle,
    useSubmitWork: () => idle,
  };
});

const profile = { id: "p1", pen_name: "Auteur Test", biography: "" } as never;
const draft = (summary: string) => ({
  id: "s1", reference: "AUT-2026-00001", status: "draft", version: 1, title: "Titre", subtitle: null,
  author_name: "Auteur Test", author_bio: null, summary, category: "livre", genre: "Droit", language: "fr",
  page_count: 191, keywords: [], pdf_path: "a.pdf", cover_path: "b.jpg", admin_note: null,
}) as never;

const submitButton = () => screen.getByRole("button", { name: /Soumettre l'ouvrage/ });

describe("SubmissionEditor — bouton « Soumettre l'ouvrage »", () => {
  it("dit clairement ce qui manque (résumé trop court, case du contrat)", () => {
    render(<SubmissionEditor profile={profile} submission={draft("Résumé de 26 caractères ok")} onClose={() => undefined} />);
    expect(submitButton()).toBeDisabled();
    expect(screen.getByText(/Pour activer le bouton, il manque/)).toBeInTheDocument();
    expect(screen.getByText(/Le résumé : 26 caractères sur 50 au minimum/)).toBeInTheDocument();
    expect(screen.getByText(/Cocher la case « J'ai lu et j'accepte le contrat »/)).toBeInTheDocument();
  });

  it("s'active quand le résumé est assez long et la case cochée", () => {
    render(<SubmissionEditor profile={profile} submission={draft("x".repeat(60))} onClose={() => undefined} />);
    expect(screen.queryByText(/Le résumé :/)).toBeNull();
    expect(submitButton()).toBeDisabled();
    fireEvent.click(screen.getByRole("checkbox"));
    expect(screen.queryByText(/Pour activer le bouton, il manque/)).toBeNull();
    expect(submitButton()).toBeEnabled();
  });
});
