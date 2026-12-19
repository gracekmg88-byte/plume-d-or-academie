import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const sub = {
  id: "s1", user_id: "u1", student_name: "Germain", university: "UCG", faculty: "Vétérinaire", academic_year: "2025",
  title: "Brucellose", description: null, category: "memoire", file_url: "u1/3. MÉMOIRE (2).pdf", cover_url: "u1/covers/1.webp",
  status: "pending", admin_note: null, created_at: "2026-12-18T16:08:09Z", updated_at: "2026-12-18T16:08:09Z",
};
const db = vi.hoisted(() => ({
  status: "pending", insertError: null as unknown, copyError: null as unknown,
  copies: [] as string[], uploads: [] as string[], publications: [] as Record<string, unknown>[],
  release: null as null | (() => void), hold: false,
  reviews: [] as unknown[], report: null as unknown, invoked: 0,
}));

vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: { id: "a" }, isAdmin: true, loading: false }) }));
vi.mock("@/components/publications/SubmissionPdfDialog", () => ({ SubmissionPdfDialog: () => null }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    functions: { invoke: async () => { db.invoked++; return { data: db.report, error: null }; } },
    storage: {
      from: () => ({
        copy: async (_s: string, dest: string) => {
          if (db.hold) await new Promise<void>((r) => { db.release = r; });
          db.copies.push(dest);
          return { error: db.copyError };
        },
        download: async () => ({ data: new Blob(["x"], { type: "application/pdf" }), error: null }),
        upload: async (dest: string) => { db.uploads.push(dest); return { error: null }; },
        getPublicUrl: (d: string) => ({ data: { publicUrl: `https://pub/${d}` } }),
      }),
    },
    from: (table: string) => ({
      select: () => ({ order: async () => ({ data: table === "student_submission_reviews" ? db.reviews : [{ ...sub, status: db.status }], error: null }) }),
      insert: async (row: Record<string, unknown>) => {
        if (table === "publications" && !db.insertError) db.publications.push(row);
        return { error: db.insertError };
      },
      update: (v: { status: string }) => ({
        eq: () => ({
          then: (ok: (r: unknown) => void) => { db.status = v.status; ok({ error: null }); },
          eq: (_c: string, expected: string) => ({
            select: async () => {
              if (db.status !== expected) return { data: [], error: null };
              db.status = v.status;
              return { data: [{ id: "s1" }], error: null };
            },
          }),
        }),
      }),
    }),
  },
}));

import AdminSubmissions from "./AdminSubmissions";
import { approveSubmission, safeFileName } from "@/lib/submission-approval";

beforeEach(() => {
  Object.assign(db, { status: "pending", insertError: null, copyError: null, copies: [], uploads: [], publications: [], release: null, hold: false, reviews: [], report: null, invoked: 0 });
});

describe("approbation d'un dépôt d'étudiant", () => {
  it("11 appuis rapides : une seule publication, et le bouton montre que ça travaille", async () => {
    db.hold = true;
    const { container } = render(
      <QueryClientProvider client={new QueryClient()}><MemoryRouter><AdminSubmissions /></MemoryRouter></QueryClientProvider>,
    );
    await screen.findByText("Brucellose");
    fireEvent.click(container.querySelector("button.text-green-600")!);
    const button = await screen.findByRole("button", { name: "Approuver et publier" });
    for (let i = 0; i < 11; i++) button.click();
    const busy = await screen.findByRole("button", { name: "Publication en cours…" });
    expect(busy).toBeDisabled();
    db.hold = false;
    db.release!();
    await waitFor(() => expect(db.publications).toHaveLength(1));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(db.copies).toHaveLength(2); // PDF + couverture
    expect(db.status).toBe("approved");
  });

  it("dépôt déjà traité ailleurs : pas de doublon", async () => {
    db.status = "approved";
    await expect(approveSubmission(sub, "")).rejects.toThrow("déjà été traité");
    expect(db.publications).toHaveLength(0);
  });

  it("fiche non créée : le dépôt redevient en attente", async () => {
    db.insertError = { message: "boom" };
    await expect(approveSubmission(sub, "")).rejects.toThrow("reste en attente");
    expect(db.status).toBe("pending");
  });

  it("copie déjà faite lors d'un essai interrompu : on continue", async () => {
    db.copyError = { message: "The resource already exists", statusCode: "409" };
    await approveSubmission(sub, "");
    expect(db.uploads).toHaveLength(0);
    expect(db.publications[0].file_url).toBe("https://pub/approved/s1-3-MEMOIRE-2.pdf");
  });

  it("copie directe refusée : passage par l'appareil", async () => {
    db.copyError = { message: "not allowed", statusCode: "403" };
    await approveSubmission(sub, "");
    expect(db.uploads).toHaveLength(2);
    expect(db.publications).toHaveLength(1);
  });

  it("nettoie le nom du fichier", () => {
    expect(safeFileName("a/3. Mémoire été (2).PDF")).toBe("3-Memoire-ete-2.pdf");
  });
});

const report = {
  id: "r1", submission_id: "s1", verdict: "blocking", real_page_count: 21, ai: null, similar_works: [], created_at: "2026-12-19T12:00:00Z",
  checks: [{ id: "complete", level: "blocking", label: "Document incomplet", detail: "Page 21" }],
};
const show = () => render(
  <QueryClientProvider client={new QueryClient()}><MemoryRouter><AdminSubmissions /></MemoryRouter></QueryClientProvider>,
);

describe("vérification avant approbation", () => {
  it("« Vérifier » lance le robot une fois, affiche le rapport et ne change pas le statut", async () => {
    db.report = report;
    show();
    fireEvent.click(await screen.findByRole("button", { name: "Vérifier" }));
    await screen.findByText("Document incomplet");
    expect(db.invoked).toBe(1);
    expect(db.status).toBe("pending");
    expect(db.publications).toHaveLength(0);
  });

  it("problème sérieux : publication seulement après confirmation", async () => {
    db.reviews = [report];
    show();
    fireEvent.click(await screen.findByRole("button", { name: "Rapport" }));
    fireEvent.click(await screen.findByRole("button", { name: "Approuver…" }));
    const button = await screen.findByRole("button", { name: "Approuver et publier" });
    expect(button).toBeDisabled();
    fireEvent.click(screen.getByRole("checkbox"));
    expect(button).toBeEnabled();
    fireEvent.click(button);
    await waitFor(() => expect(db.publications).toHaveLength(1));
  });

  it("refus : motif déjà écrit d'après le rapport", async () => {
    db.reviews = [report];
    show();
    fireEvent.click(await screen.findByRole("button", { name: "Rapport" }));
    fireEvent.click(await screen.findByRole("button", { name: "Refuser…" }));
    expect((await screen.findByRole("textbox") as HTMLTextAreaElement).value).toContain("le document est incomplet");
  });
});
