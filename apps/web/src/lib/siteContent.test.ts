import { describe, expect, it } from "vitest";
import { LANDING_DEFAULTS, LANDING_FORM, mergeLanding } from "./siteContent";

describe("landing texts", () => {
  it("uses the admin's text and the default for the rest", () => {
    const l = mergeLanding({ hero_title: "Новый", cta_label: "  ", unknown: "x" });
    expect(l.hero_title).toBe("Новый");
    expect(l.cta_label).toBe(LANDING_DEFAULTS.cta_label);
    expect("unknown" in l).toBe(false);
  });

  it("has a form field for every text", () => {
    expect(LANDING_FORM.map((f) => f.key).sort()).toEqual(Object.keys(LANDING_DEFAULTS).sort());
  });
});
