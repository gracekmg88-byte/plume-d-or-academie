import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act } from "@testing-library/react";

const rpc = vi.fn();
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: (...a: unknown[]) => rpc(...a) } }));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: { id: "lecteur-1" } }) }));
vi.mock("@capacitor/core", () => ({ Capacitor: { getPlatform: () => "web" } }));

import { useReadingTracker } from "./useReadingTracker";

let ioCallback: ((entries: Partial<IntersectionObserverEntry>[]) => void) | null = null;
class FakeIO {
  constructor(cb: (entries: Partial<IntersectionObserverEntry>[]) => void) { ioCallback = cb; }
  observe() {}
  disconnect() {}
}

const pageCalls = () => rpc.mock.calls.filter((c) => c[0] === "reading_record_page");
let visibility: DocumentVisibilityState = "visible";

beforeEach(() => {
  vi.useFakeTimers();
  rpc.mockReset();
  rpc.mockImplementation(async (fn: string) => {
    if (fn === "reading_session_start") return { data: { tracked: true, session_id: "s-1", min_seconds: 20, activity_seconds: 90 }, error: null };
    return { data: "counted", error: null };
  });
  (globalThis as unknown as { IntersectionObserver: unknown }).IntersectionObserver = FakeIO;
  const el = document.createElement("div");
  el.id = "document-viewer";
  document.body.appendChild(el);
  visibility = "visible";
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => visibility });
});

afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = "";
});

async function setup(page = 3) {
  const hook = renderHook(({ p }) => useReadingTracker("pub-1", p, "document-viewer", true), { initialProps: { p: page } });
  await act(async () => { await Promise.resolve(); });
  act(() => ioCallback?.([{ isIntersecting: true, intersectionRatio: 1 }]));
  return hook;
}

async function advance(ms: number, activeEvery = 10_000) {
  for (let t = 0; t < ms; t += 1000) {
    if (activeEvery && t % activeEvery === 0) window.dispatchEvent(new Event("pointermove"));
    await act(async () => { vi.advanceTimersByTime(1000); await Promise.resolve(); });
  }
}

describe("useReadingTracker", () => {
  it("ouvre une session pour l'ouvrage", async () => {
    await setup();
    expect(rpc).toHaveBeenCalledWith("reading_session_start", expect.objectContaining({ _publication_id: "pub-1", _platform: "web" }));
  });

  it("n'envoie rien avant 20 s d'affichage (une simple ouverture ne compte pas)", async () => {
    await setup();
    await advance(15_000);
    expect(pageCalls()).toHaveLength(0);
  });

  it("envoie un seul signal pour une page lue plus de 20 s", async () => {
    await setup(3);
    await advance(45_000);
    expect(pageCalls()).toHaveLength(1);
    expect(pageCalls()[0][1]).toMatchObject({ _session_id: "s-1", _seq: 0, _page: 3, _active: true });
    expect(pageCalls()[0][1]._visible_ms).toBeGreaterThanOrEqual(20_000);
  });

  it("ne compte pas le temps sans activité de lecture", async () => {
    await setup();
    act(() => ioCallback?.([{ isIntersecting: false, intersectionRatio: 0 }]));
    await advance(100_000, 0); // lecteur hors écran, aucune interaction depuis 100 s
    act(() => ioCallback?.([{ isIntersecting: true, intersectionRatio: 1 }]));
    await advance(60_000, 0); // lecteur visible mais toujours aucune activité
    expect(pageCalls()).toHaveLength(0);
    window.dispatchEvent(new Event("pointermove")); // l'utilisateur reprend sa lecture
    await advance(25_000);
    expect(pageCalls()).toHaveLength(1);
  });

  it("ne compte pas quand l'application est en arrière-plan", async () => {
    await setup();
    visibility = "hidden";
    await advance(60_000);
    expect(pageCalls()).toHaveLength(0);
  });

  it("ne compte pas quand le lecteur n'est pas à l'écran", async () => {
    await setup();
    act(() => ioCallback?.([{ isIntersecting: false, intersectionRatio: 0 }]));
    await advance(60_000);
    expect(pageCalls()).toHaveLength(0);
  });

  it("numérote les signaux de pages différentes", async () => {
    const hook = await setup(1);
    await advance(21_000);
    hook.rerender({ p: 2 });
    await advance(21_000);
    expect(pageCalls().map((c) => [c[1]._seq, c[1]._page])).toEqual([[0, 1], [1, 2]]);
  });

  it("ne suit rien si le serveur répond « non suivi »", async () => {
    rpc.mockImplementation(async (fn: string) =>
      fn === "reading_session_start" ? { data: { tracked: false, reason: "not_premium" }, error: null } : { data: "x", error: null });
    await setup();
    await advance(60_000);
    expect(pageCalls()).toHaveLength(0);
  });
});
