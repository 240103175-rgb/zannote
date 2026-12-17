import { describe, expect, it } from "vitest";
import type { SavedArticle } from "./api/client";
import { articleLabel, groupByLaw, savedHref } from "./saved";

const item = (id: string, slug: string, ord: number): SavedArticle => ({
  id, law_slug: slug, law_title: slug === "labor-code" ? "Трудовой кодекс РК" : "ГК РК", path: `Глава 1 > Статья ${ord}`,
  ord, excerpt: "…", note: null, created_at: "2026-12-16T10:00:00Z", updated_at: null,
});

describe("saved articles", () => {
  it("links to the article with a way back", () => {
    expect(savedHref(item("a", "labor-code", 52))).toBe("/library/labor-code?article=52&from=%2Flibrary%2Fsaved");
  });

  it("groups by law, newest law first, articles in reading order", () => {
    const groups = groupByLaw([item("a", "labor-code", 68), item("b", "civil-code", 9), item("c", "labor-code", 52)]);
    expect(groups.map((g) => g.slug)).toEqual(["labor-code", "civil-code"]);
    expect(groups[0]!.items.map((i) => i.ord)).toEqual([52, 68]);
    expect(groups[0]!.title).toBe("Трудовой кодекс РК");
  });

  it("names the article by its last path part", () => {
    expect(articleLabel("Глава 6 > Статья 68. Рабочее время")).toBe("Статья 68. Рабочее время");
    expect(articleLabel("Статья 1")).toBe("Статья 1");
  });
});
