import { describe, expect, it } from "vitest";
import { buildToc, citation, shortLaw, snippetParts, splitPath, isLawSource, lawUri } from "./law";

describe("law reading helpers", () => {
  it("splits a path into chapter and article", () => {
    expect(splitPath("Глава 6 > Статья 68 > п. 1")).toEqual({ chapter: "Глава 6", article: "Статья 68" });
    expect(splitPath("Статья 5")).toEqual({ chapter: "", article: "Статья 5" });
    expect(splitPath("5-тарау > 52-бап")).toEqual({ chapter: "5-тарау", article: "52-бап" });
  });

  it("builds a table of contents with each article once", () => {
    const toc = buildToc([
      { ord: 3, path: "Глава 6 > Статья 68 > п. 1", text: "Статья 68. Рабочее время\n1. Не более 40 часов." },
      { ord: 4, path: "Глава 6 > Статья 68 > п. 2", text: "2. Меньше можно." },
      { ord: 5, path: "Глава 7 > Статья 88", text: "Статья 88. Отпуск" },
    ]);
    expect(toc).toEqual([
      { label: "Глава 6", articles: [{ ord: 3, label: "Статья 68. Рабочее время" }] },
      { label: "Глава 7", articles: [{ ord: 5, label: "Статья 88. Отпуск" }] },
    ]);
  });

  it("cites with the short law name, article and point", () => {
    expect(shortLaw("Трудовой кодекс РК")).toBe("ТК РК");
    expect(citation("Трудовой кодекс РК", "Глава 6 > Статья 68 > п. 1", " 1. Не более 40 часов. ", "https://z/x"))
      .toBe("«1. Не более 40 часов.»\n— ТК РК, Статья 68, п. 1. Источник: https://z/x");
  });

  it("marks search hits", () => {
    expect(snippetParts("в период «‹нетрудоспособности›» работника")).toEqual([
      { text: "в период ", hit: false }, { text: "нетрудоспособности", hit: true }, { text: " работника", hit: false },
    ]);
  });
});

describe("library law sources", () => {
  it("tells a text-only library law from the user's own document", () => {
    expect(lawUri({ slug: "custom-ab", url: "" })).toBe("library:custom-ab");
    expect(lawUri({ slug: "labor-code", url: "https://adilet.zan.kz/rus/docs/K1500000414" })).toContain("adilet");
    expect(isLawSource({ kind: "text", uri: "library:custom-ab" })).toBe(true);
    expect(isLawSource({ kind: "adilet", uri: "https://adilet.zan.kz/x" })).toBe(true);
    expect(isLawSource({ kind: "text", uri: null })).toBe(false);
  });
});
