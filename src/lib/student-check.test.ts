import { describe, expect, it } from "vitest";
import { aiChecks, fileChecks, validAcademicYear, type StudentAi } from "../../supabase/functions/_shared/student-check";
import { rejectionDraft } from "./rejection-draft";

const sub = { category: "memoire", title: "Brucellose", student_name: "Germain", university: "UCG", academic_year: "2024-2025" };
const good: StudentAi = {
  document_kind: "memoire", complete: true, title_match: "identique", author_match: "identique", university_match: "identique",
  year_match: "identique", description_match: true, problems: [],
  structure: { introduction: true, development: true, conclusion: true, bibliography: true },
};
const level = (ai: StudentAi, id: string, full = true) => aiChecks(ai, sub, full).find((c) => c.id === id)?.level;

describe("vérification des mémoires étudiants", () => {
  it("document en règle : aucun reproche", () => {
    expect(aiChecks(good, sub, true).every((c) => c.level === "ok")).toBe(true);
    expect(rejectionDraft(aiChecks(good, sub, true))).toBe("");
  });
  it("document coupé : sérieux si tout a été lu, simple avertissement sur extraits", () => {
    expect(level({ ...good, complete: false }, "complete")).toBe("blocking");
    expect(level({ ...good, complete: false }, "complete", false)).toBe("warning");
  });
  it("autre auteur : sérieux ; nom absent : avertissement", () => {
    expect(level({ ...good, author_match: "different" }, "match_author")).toBe("blocking");
    expect(level({ ...good, author_match: "absent" }, "match_author")).toBe("warning");
  });
  it("document sans rapport : un seul reproche sérieux, sans redites", () => {
    const c = aiChecks({ ...good, document_kind: "autre", complete: false, problems: [{ type: "autre", severity: "blocking", detail: "x" }] }, sub, true);
    expect(c.filter((x) => x.level === "blocking").map((x) => x.id)).toEqual(["kind"]);
  });
  it("années académiques", () => {
    const now = new Date("2026-12-19");
    expect(["2025-2026", "2025 – 2026", "2025"].every((y) => validAcademicYear(y, now))).toBe(true);
    expect(["2025-2456", "2030-2031", "", null].some((y) => validAcademicYear(y, now))).toBe(false);
  });
  it("PDF illisible et motif de refus limité à 500 caractères", () => {
    const c = fileChecks({ category: "memoire", academicYear: "2025-2456", description: "", realPages: null, textChars: 0, coverPresent: false, cover: null });
    expect(c.find((x) => x.id === "pdf")?.level).toBe("blocking");
    const all = ["pdf", "complete", "kind", "structure", "match_title", "match_author", "match_university", "match_year", "summary", "cover", "same_title", "copy"]
      .map((id) => ({ id, level: "warning" as const, label: id }));
    const d = rejectionDraft([...all, { id: "complete", level: "blocking", label: "" }]);
    expect(d.length).toBeLessThanOrEqual(500);
    expect(d.split("\n")[1]).toContain("incomplet");
    expect(d).toContain("déposez-le à nouveau");
  });
});
