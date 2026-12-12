import { beforeAll, describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";

// isolate: false : le vrai lecteur peut déjà être en cache (autre fichier de test) ; on vide le
// cache des modules pour que la doublure ci-dessous soit bien utilisée.
let SubmissionPdfDialog: typeof import("./SubmissionPdfDialog").SubmissionPdfDialog;
beforeAll(async () => {
  vi.resetModules();
  vi.doMock("@/components/publications/ProtectedPdfViewer", () => ({
    ProtectedPdfViewer: ({ fileUrl }: { fileUrl: string }) => <div data-testid="viewer">{fileUrl}</div>,
  }));
  ({ SubmissionPdfDialog } = await import("./SubmissionPdfDialog"));
});

describe("SubmissionPdfDialog — PDF soumis lu dans la page", () => {
  it("demande un lien puis affiche le lecteur intégré (et un lien de secours)", async () => {
    const getUrl = vi.fn().mockResolvedValue("https://x.supabase.co/storage/v1/object/sign/author-submissions/u/s/m.pdf?token=t");
    render(<SubmissionPdfDialog open onOpenChange={() => undefined} title="Mon livre" getUrl={getUrl} />);
    expect(screen.getByText(/Préparation du PDF/)).toBeInTheDocument();
    expect(await screen.findByTestId("viewer")).toHaveTextContent("author-submissions/u/s/m.pdf");
    expect(screen.getByRole("link", { name: /Nouvel onglet/ })).toHaveAttribute("target", "_blank");
    expect(getUrl).toHaveBeenCalledTimes(1);
  });

  it("affiche l'erreur et permet de réessayer", async () => {
    const getUrl = vi.fn().mockRejectedValueOnce(new Error("Object not found")).mockResolvedValue("https://x/ok.pdf");
    render(<SubmissionPdfDialog open onOpenChange={() => undefined} title="Mon livre" getUrl={getUrl} />);
    expect(await screen.findByText(/Impossible d'obtenir le fichier : Object not found/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Réessayer/ }));
    expect(await screen.findByTestId("viewer")).toHaveTextContent("https://x/ok.pdf");
    expect(getUrl).toHaveBeenCalledTimes(2);
  });

  it("ne demande rien tant que la fenêtre est fermée", () => {
    const getUrl = vi.fn();
    render(<SubmissionPdfDialog open={false} onOpenChange={() => undefined} title="Mon livre" getUrl={getUrl} />);
    expect(getUrl).not.toHaveBeenCalled();
  });
});
