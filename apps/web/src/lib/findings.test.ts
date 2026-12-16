import { describe, expect, it } from "vitest";
import { applyFilters, checkedCount, filterCounts, NO_FILTERS, readFilters, reviewHeadline, writeFilters } from "./findings";

const items = [
  { id: 1, verdict: "conflict" as const, decision: "accepted" as const },
  { id: 2, verdict: "conflict" as const, decision: "open" as const },
  { id: 3, verdict: "compliant" as const, decision: null },
  { id: 4, verdict: "not_covered" as const, decision: "dismissed" as const },
];

describe("finding filters", () => {
  it("filters by verdict and decision together; a missing decision is open", () => {
    expect(applyFilters(items, NO_FILTERS)).toHaveLength(4);
    expect(applyFilters(items, { verdict: "conflict", decision: "all" }).map((x) => x.id)).toEqual([1, 2]);
    expect(applyFilters(items, { verdict: "conflict", decision: "open" }).map((x) => x.id)).toEqual([2]);
    expect(applyFilters(items, { verdict: "all", decision: "open" }).map((x) => x.id)).toEqual([2, 3]);
  });

  it("counts each option against the other filter", () => {
    const c = filterCounts(items, { verdict: "conflict", decision: "all" });
    expect(c.decision).toEqual({ all: 2, open: 1, accepted: 1, dismissed: 0, edited: 0, deferred: 0, verify: 0 });
    expect(c.verdict.all).toBe(4);
    expect(c.verdict.compliant).toBe(1);
  });

  it("round-trips through the URL and keeps other parameters", () => {
    const f = readFilters("?tab=review&review=r1&show=conflict&status=accepted");
    expect(f).toEqual({ verdict: "conflict", decision: "accepted" });
    expect(writeFilters("?tab=review&review=r1&show=conflict", { verdict: "all", decision: "open" }))
      .toBe("?tab=review&review=r1&status=open");
    expect(readFilters("?show=bogus")).toEqual(NO_FILTERS);
    expect(writeFilters("", NO_FILTERS)).toBe("");
  });
});

describe("review summary", () => {
  it("does not count clauses the model never answered as checked (#303)", () => {
    expect(checkedCount({ clause_total: 6, conflicts: 2, unchecked: 3 })).toBe("проверено пунктов: 3 из 6");
    expect(checkedCount({ clause_total: 6, conflicts: 2, unchecked: 0 })).toBe("6 пунктов проверено");
  });

  it("does not promise a clean contract while some clauses are unchecked (#303)", () => {
    expect(reviewHeadline({ clause_total: 6, conflicts: 0, unchecked: 0 })).toBe("Противоречий с законом не найдено");
    expect(reviewHeadline({ clause_total: 6, conflicts: 0, unchecked: 3 })).toBe("В проверенных пунктах противоречий не найдено");
    expect(reviewHeadline({ clause_total: 6, conflicts: 2, unchecked: 3 })).toBe("2 пункта противоречат закону");
  });
});
