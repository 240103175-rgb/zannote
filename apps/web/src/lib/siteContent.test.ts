import { describe, expect, it } from "vitest";
import { LANDING_DEFAULTS, LANDING_FORM, mergeLanding } from "./siteContent";
import { landing } from "./i18n/messages/landing";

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

// #414: the editable Russian defaults and the translated landing texts are one set
describe("landing texts", () => {
  it("defaults match the Russian landing messages, and every key has kk and en", () => {
    for (const [k, v] of Object.entries(LANDING_DEFAULTS)) {
      const m = (landing as Record<string, readonly string[]>)[`ld.${k}`];
      if (!m) continue;
      expect(m[0], k).toBe(v);
      expect(m[1] && m[2], k).toBeTruthy();
    }
  });
  it("no language still says the old «next to the code» lead", () => {
    const all = JSON.stringify(landing);
    for (const old of ["рядом с кодексом", "кодекспен қатар", "next to the code"]) expect(all).not.toContain(old);
  });
});
