import { describe, expect, it } from "vitest";
import { contractRisk, decidedShare, sortReviews, type ReviewRow } from "./contracts";

const r = (id: string, more: Partial<ReviewRow>): ReviewRow & { id: string } => ({
  id, created_at: `2026-12-1${id}T00:00:00Z`, source_title: `Договор ${id}`, status: "done", ...more,
});
const a = r("1", { by_severity: { critical: 1, high: 2 }, by_decision: { open: 3 } });
const b = r("2", { title: "Аренда", by_severity: { low: 1 }, by_decision: { open: 0, accepted: 1 } });
const c = r("3", { by_severity: {}, by_decision: {} });

describe("contracts dashboard", () => {
  it("counts risks and decided share", () => {
    expect(contractRisk(a)).toEqual({ risks: 3, critical: 1 });
    expect(decidedShare(a)).toBe(0);
    expect(decidedShare(b)).toBe(1);
    expect(decidedShare(c)).toBeNull();
  });
  it("sorts by date, name, risk and progress", () => {
    expect(sortReviews([a, b, c], "date").map((x) => x.id)).toEqual(["3", "2", "1"]);
    expect(sortReviews([a, b, c], "name").map((x) => x.id)).toEqual(["2", "1", "3"]);
    expect(sortReviews([c, b, a], "risk").map((x) => x.id)).toEqual(["1", "2", "3"]);
    expect(sortReviews([c, b, a], "progress").map((x) => x.id)).toEqual(["1", "2", "3"]);
  });
});
