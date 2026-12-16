import { describe, expect, it } from "vitest";
import { orderByIds } from "./useRecommendations";

describe("orderByIds", () => {
  it("garde l'ordre du classement et ignore les ouvrages absents", () => {
    const rows = [{ id: "b" }, { id: "a" }, { id: "c" }];
    expect(orderByIds(["c", "x", "a"], rows).map((r) => r.id)).toEqual(["c", "a"]);
  });
  it("renvoie une liste vide sans classement", () => {
    expect(orderByIds([], [{ id: "a" }])).toEqual([]);
  });
});
