import { describe, expect, it } from "vitest";
import { answerToText, excerpt, highlightSupport, plural, splitQuote } from "./text";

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
  it("keeps the trailing line break outside the highlight", () => {
    const chunk = "1. Работник вправе расторгнуть трудовой договор, предупредив работодателя за месяц.\n\nДалее.";
    const segs = highlightSupport(chunk, "работник вправе расторгнуть трудовой договор");
    expect(segs.filter((s) => s.hit).map((s) => s.text)).toEqual([
      "1. Работник вправе расторгнуть трудовой договор, предупредив работодателя за месяц.",
    ]);
    expect(segs.map((s) => s.text).join("")).toBe(chunk);
  });
  it("marks nothing when overlap is weak", () => {
    expect(highlightSupport("Совсем другой текст.", "налог на имущество").some((s) => s.hit)).toBe(false);
  });
});

describe("splitQuote", () => {
  it("marks the violating words inside a clause", () => {
    expect(splitQuote("Рабочая неделя — 48 часов в неделю.", "48 часов в неделю")).toEqual([
      { text: "Рабочая неделя — ", hit: false },
      { text: "48 часов в неделю", hit: true },
      { text: ".", hit: false },
    ]);
  });
  it("leaves the clause untouched when there is no quote or it is not found", () => {
    expect(splitQuote("Пункт договора.", null)).toEqual([{ text: "Пункт договора.", hit: false }]);
    expect(splitQuote("Пункт договора.", "чего-то нет")).toEqual([{ text: "Пункт договора.", hit: false }]);
  });
});


describe("answerToText", () => {
  it("puts sources after each sentence", () => {
    const t = answerToText({
      question: "Можно ли уволить?",
      sentences: [{ text: "Нельзя.", citations: [{ source_title: "ТК РК", path: "Статья 54 > п. 1" }] }],
    });
    expect(t).toContain("Вопрос: Можно ли уволить?");
    expect(t).toContain("Нельзя. [ТК РК, Статья 54 > п. 1]");
  });
});

describe("excerpt", () => {
  it("keeps a complete snippet without an ellipsis", () => {
    expect(excerpt("Отпуск предоставляется ежегодно.\n")).toBe("Отпуск предоставляется ежегодно.");
  });
  it("ends a cut-off snippet on a whole word", () => {
    const cut = `${"слово ".repeat(39)}обрезан`; // 240 chars, the last word was cut by the API
    const out = excerpt(cut);
    expect(out.endsWith("слово…")).toBe(true);
    expect(out).not.toContain("обрезан");
  });
  it("drops a dangling comma before the ellipsis", () => {
    expect(excerpt(`${"а".repeat(200)}, ${"б".repeat(38)}`)).toBe(`${"а".repeat(200)}…`);
  });
});
