import { describe, expect, it } from "vitest";
import { comingYear, seasonFor } from "./season";

describe("seasonFor", () => {
  it("is New Year from 1 December to 14 January", () => {
    expect(seasonFor(new Date(2026, 11, 1), "")).toBe("newyear");
    expect(seasonFor(new Date(2026, 11, 31), "")).toBe("newyear");
    expect(seasonFor(new Date(2027, 0, 14), "")).toBe("newyear");
  });
  it("switches itself off the rest of the year", () => {
    expect(seasonFor(new Date(2027, 0, 15), "")).toBeNull();
    expect(seasonFor(new Date(2026, 10, 30), "")).toBeNull();
    expect(seasonFor(new Date(2026, 6, 1), "")).toBeNull();
  });
  it("can be forced on or off", () => {
    expect(seasonFor(new Date(2026, 6, 1), "newyear")).toBe("newyear");
    expect(seasonFor(new Date(2026, 11, 20), "off")).toBeNull();
  });
});

describe("comingYear", () => {
  it("welcomes next year in December and the current one in January", () => {
    expect(comingYear(new Date(2026, 11, 12))).toBe(2027);
    expect(comingYear(new Date(2027, 0, 5))).toBe(2027);
  });
});
