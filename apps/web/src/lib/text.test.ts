import { describe, expect, it } from "vitest";
import { highlightSupport, plural } from "./text";

describe("plural", () => {
  it.each([[1, "1 источник"], [3, "3 источника"], [5, "5 источников"], [11, "11 источников"], [22, "22 источника"]])(
    "%i", (n, out) => expect(plural(n, "источник", "источника", "источников")).toBe(out),
  );
});

describe("highlightSupport", () => {
  it("marks the sentence that supports the claim", () => {
    const chunk = "Статья 54. Ограничение. 1. Не допускается расторжение трудового договора в период временной нетрудоспособности.";
    const segs = highlightSupport(chunk, "Нельзя расторгнуть трудовой договор в период нетрудоспособности");
    expect(segs.filter((s) => s.hit).map((s) => s.text.trim())).toEqual([
      "1. Не допускается расторжение трудового договора в период временной нетрудоспособности.",
    ]);
    expect(segs.map((s) => s.text).join("")).toBe(chunk);
  });
  it("treats line breaks as boundaries so headings are not highlighted", () => {
    const chunk = "Статья 54. Ограничение расторжения\n1. Не допускается расторжение договора в период нетрудоспособности.";
    const segs = highlightSupport(chunk, "расторжение договора в период нетрудоспособности");
    expect(segs.filter((s) => s.hit).map((s) => s.text)).toEqual(["1. Не допускается расторжение договора в период нетрудоспособности."]);
    expect(segs.map((s) => s.text).join("")).toBe(chunk);
  });
  it("marks nothing when overlap is weak", () => {
    expect(highlightSupport("Совсем другой текст.", "налог на имущество").some((s) => s.hit)).toBe(false);
  });
});
