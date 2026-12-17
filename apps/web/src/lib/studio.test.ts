import { describe, expect, it } from "vitest";
import { ALL, byRisk, cut, heat, hits, matches, nextOpen, overall, progress, quoteRange, related, severityCounts, spans, step, type StudioFinding } from "./studio";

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

describe("studio 2 helpers", () => {
  const base = { verdict: "conflict" as const, clause_text: "", char_start: 0, char_end: 0 };
  const a: StudioFinding = { ...base, id: "a", ord: 1, path: "2. Время > п. 2.1", severity: "critical", category: "working_time" };
  const b: StudioFinding = { ...base, id: "b", ord: 2, path: "2. Время > п. 2.2", severity: "low", category: "working_time" };
  const c: StudioFinding = { ...base, id: "c", ord: 3, path: "3. Оплата > п. 3.1", verdict: "compliant", bookmarked: true };

  it("draws one heat cell per section with its worst finding", () => {
    expect(heat([b, c, a])).toEqual([
      { section: "2. Время", sev: "critical", risks: 2, total: 2, firstId: "a" },
      { section: "3. Оплата", sev: "none", risks: 0, total: 1, firstId: "c" },
    ]);
  });

  it("labels the overall risk by the worst open finding", () => {
    expect(overall([a, b, c])).toBe("critical");
    expect(overall([{ ...a, decision: "accepted" }, b])).toBe("low");
    expect(overall([c])).toBe("none");
  });

  it("finds search hits and cuts text around them", () => {
    expect(hits("Ёлка и елка", "елка")).toEqual([[0, 4], [7, 11]]);
    expect(hits("abc", "a")).toEqual([]);
    expect(cut("hello world", 10, [{ from: 16, to: 21, tag: "hit" }])).toEqual([
      { text: "hello ", start: 10 },
      { text: "world", start: 16, tag: "hit" },
    ]);
  });

  it("finds the quoted wording inside its clause", () => {
    const f = { ...a, clause_text: "2.1. С 9 до 19, шесть дней.", char_start: 100, char_end: 127, quote: "шесть дней" };
    expect(quoteRange(f)).toEqual({ from: 116, to: 126 });
    expect(quoteRange({ ...f, quote: "семь дней" })).toBeNull();
  });

  it("filters bookmarks and lists related findings", () => {
    expect([a, b, c].filter((f) => matches(f, { ...ALL, kind: "bookmarked" })).map((f) => f.id)).toEqual(["c"]);
    expect(related(b, [a, b, c]).map((f) => f.id)).toEqual(["a"]);
  });
});

describe("nextOpen (#404 sequential review)", () => {
  const list = [
    { id: "a", decision: "accepted" }, { id: "b", decision: "open" },
    { id: "c", decision: "dismissed" }, { id: "d", decision: "open" },
  ];
  it("goes to the next undecided finding after the current one", () => {
    expect(nextOpen(list, "b")?.id).toBe("d");
    expect(nextOpen(list, "a")?.id).toBe("b");
  });
  it("wraps around and never returns the current one", () => {
    expect(nextOpen(list, "d")?.id).toBe("b");
    expect(nextOpen([{ id: "x", decision: "open" }], "x")).toBeNull();
  });
  it("is null when everything is decided", () => {
    expect(nextOpen(list.map((f) => ({ ...f, decision: "accepted" })), "a")).toBeNull();
  });
});
