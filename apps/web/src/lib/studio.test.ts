import { describe, expect, it } from "vitest";
import { ALL, byRisk, matches, progress, severityCounts, spans, step, type StudioFinding } from "./studio";

const text = "1.1. Срок 6 месяцев.\n1.2. Неделя 57 часов.\n1.3. Прочее.";
const at = (s: string) => [text.indexOf(s), text.indexOf(s) + s.length] as const;
const f = (id: string, ord: number, clause: string, more: Partial<StudioFinding> = {}): StudioFinding => {
  const [a, b] = at(clause);
  return { id, ord, path: `п. ${id}`, verdict: "conflict", clause_text: clause, char_start: a, char_end: b, ...more };
};
const items = [
  f("1", 0, "1.1. Срок 6 месяцев.", { severity: "high" }),
  f("2", 1, "1.2. Неделя 57 часов.", { severity: "critical", decision: "accepted" }),
  f("3", 2, "1.3. Прочее.", { verdict: "compliant", severity: "none" }),
  { id: "m", ord: 10000, path: "workplace", kind: "missing", verdict: "conflict", severity: "medium", clause_text: "", char_start: 58, char_end: 58 } as StudioFinding,
];

describe("studio helpers", () => {
  it("orders by risk, then by place in the document", () => {
    expect(byRisk(items).map((x) => x.id)).toEqual(["2", "1", "m", "3"]);
  });

  it("filters by search, severity, decision and kind", () => {
    expect(items.filter((x) => matches(x, { ...ALL, q: "НЕДЕЛЯ 57" })).map((x) => x.id)).toEqual(["2"]);
    expect(items.filter((x) => matches(x, { ...ALL, severity: "risks" })).map((x) => x.id)).toEqual(["1", "2", "m"]);
    expect(items.filter((x) => matches(x, { ...ALL, decision: "open" })).map((x) => x.id)).toEqual(["1", "3", "m"]);
    expect(items.filter((x) => matches(x, { ...ALL, kind: "missing" })).map((x) => x.id)).toEqual(["m"]);
  });

  it("counts progress over the findings that need a decision", () => {
    expect(progress(items)).toEqual({ decided: 1, total: 3 });
    expect(severityCounts(items).critical).toBe(1);
  });

  it("cuts the document into plain text and clause spans", () => {
    const s = spans(text, items);
    expect(s.map((x) => x.text).join("")).toBe(text);
    expect(s.filter((x) => x.finding).map((x) => x.finding!.id)).toEqual(["1", "2", "3"]);
  });

  it("steps through the list and wraps", () => {
    expect(step(items, null, 1)?.id).toBe("1");
    expect(step(items, "m", 1)?.id).toBe("1");
    expect(step(items, "1", -1)?.id).toBe("m");
  });
});
