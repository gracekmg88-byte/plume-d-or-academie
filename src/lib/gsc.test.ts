import { beforeEach, describe, expect, it, vi } from "vitest";

const invoke = vi.hoisted(() => vi.fn());
vi.mock("@/integrations/supabase/client", () => ({ supabase: { functions: { invoke } } }));
import { countStates, isFresh, notifyGoogle, readIndexReport, runIndexReport, sitemapUrls } from "./gsc";

const xml = (n: number) => `<urlset>${Array.from({ length: n }, (_, i) => `<url><loc>https://x.test/${i}</loc></url>`).join("")}</urlset>`;

beforeEach(() => {
  localStorage.clear();
  invoke.mockReset();
  vi.stubGlobal("fetch", vi.fn(async () => new Response(xml(23))));
});

describe("état d'indexation Google", () => {
  it("lit les adresses du plan du site sans doublon", () => {
    expect(sitemapUrls("<loc>https://a/1</loc><loc> https://a/1 </loc><loc>https://a/?a=1&amp;b=2</loc>")).toEqual(["https://a/1", "https://a/?a=1&b=2"]);
  });
  it("interroge par groupes de 10, compte et garde le résultat", async () => {
    invoke.mockImplementation(async (_f, { body }) => ({ data: { results: body.urls.map((url: string) => ({ url, state: "indexed", label: "" })) }, error: null }));
    const steps: number[] = [];
    const r = await runIndexReport((d) => steps.push(d));
    expect(invoke).toHaveBeenCalledTimes(3);
    expect(steps).toEqual([0, 10, 20, 23]);
    expect(countStates(r.results).indexed).toBe(23);
    expect(isFresh(readIndexReport())).toBe(true);
  });
  it("une panne ne devient jamais « 0 page indexée »", async () => {
    invoke.mockImplementation(async (_f, { body }) => ({ data: { results: body.urls.map((url: string) => ({ url, state: "error", label: "" })) }, error: null }));
    await expect(runIndexReport(() => {})).rejects.toThrow();
    expect(readIndexReport()).toBeNull();
  });
  it("prévenir Google ne fait jamais échouer l'approbation", async () => {
    invoke.mockRejectedValue(new Error("panne"));
    expect(() => notifyGoogle()).not.toThrow();
    await Promise.resolve();
  });
});
