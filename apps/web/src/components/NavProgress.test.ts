import { describe, expect, it } from "vitest";
import { leavesPage } from "./NavProgress";

describe("leavesPage", () => {
  const here = "https://zannote.kz/app";
  it("is true for another page of the site", () => {
    expect(leavesPage("/app/n/1", here)).toBe(true);
    expect(leavesPage("https://zannote.kz/pricing", here)).toBe(true);
  });
  it("is false for the same page, an anchor or a query on it", () => {
    expect(leavesPage("/app", here)).toBe(false);
    expect(leavesPage("#main", here)).toBe(false);
    expect(leavesPage("/app?tab=review", here)).toBe(false);
  });
  it("is false for another site", () => {
    expect(leavesPage("https://adilet.zan.kz/rus/docs/K1500000414", here)).toBe(false);
  });
});
