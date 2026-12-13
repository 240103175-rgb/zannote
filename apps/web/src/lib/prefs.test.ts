import { describe, expect, it } from "vitest";
import { DEFAULT_PREFS, parsePrefs } from "./prefs";

describe("parsePrefs", () => {
  it("falls back to defaults for missing or broken data", () => {
    expect(parsePrefs(null)).toEqual(DEFAULT_PREFS);
    expect(parsePrefs("not json")).toEqual(DEFAULT_PREFS);
  });
  it("keeps valid values and drops unknown ones", () => {
    expect(parsePrefs('{"snow":false,"garland":true,"theme":"dark"}')).toEqual({ snow: false, garland: true, theme: "dark" });
    expect(parsePrefs('{"snow":"no","theme":"purple"}')).toEqual(DEFAULT_PREFS);
  });
});
