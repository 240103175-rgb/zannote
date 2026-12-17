import { describe, expect, it } from "vitest";
import { diffStats, diffWords } from "./redline";

const join = (segs: { kind: string; text: string }[], keep: string) =>
  segs.filter((s) => s.kind === "same" || s.kind === keep).map((s) => s.text).join("");

describe("redline", () => {
  it("marks only the changed words", () => {
    const a = "2.1. Продолжительность рабочего времени составляет 48 часов в неделю.";
    const b = "2.1. Продолжительность рабочего времени составляет 40 часов в неделю.";
    const segs = diffWords(a, b);
    expect(segs.filter((s) => s.kind === "del").map((s) => s.text.trim())).toEqual(["48"]);
    expect(segs.filter((s) => s.kind === "add").map((s) => s.text.trim())).toEqual(["40"]);
  });

  it("rebuilds both texts exactly", () => {
    const a = "Срок 6 месяцев.\nОплата раз в месяц.\n";
    const b = "Срок 3 месяца.\nОплата не реже раза в месяц.\nМесто работы: [адрес].\n";
    const segs = diffWords(a, b);
    expect(join(segs, "del")).toBe(a);
    expect(join(segs, "add")).toBe(b);
    expect(diffStats(segs).added).toBeGreaterThan(0);
  });

  it("handles equal and empty texts", () => {
    expect(diffWords("abc", "abc")).toEqual([{ kind: "same", text: "abc" }]);
    expect(diffWords("", "")).toEqual([]);
    expect(diffWords("", "новый")).toEqual([{ kind: "add", text: "новый" }]);
  });
});
