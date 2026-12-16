import { describe, expect, it } from "vitest";
import { MESSAGES } from "./messages";
import { countText, translate } from "./core";

/** Keys whose Russian (or another) column is empty on purpose. */
const BLANK_OK: Record<string, number[]> = {
  "pal.a-login.hint": [0, 1, 2],
  "legal.ruOnly": [0], // shown only to kk/en readers: the legal text itself is Russian
};

describe("interface texts (#323)", () => {
  it("every key has ru, kk and en", () => {
    const missing: string[] = [];
    for (const [key, entry] of Object.entries(MESSAGES)) {
      expect(entry).toHaveLength(3);
      entry.forEach((text, i) => {
        if (!text.trim() && !(BLANK_OK[key] ?? []).includes(i)) missing.push(`${key}[${["ru", "kk", "en"][i]}]`);
      });
    }
    expect(missing).toEqual([]);
  });

  it("placeholders are the same in all three languages", () => {
    const vars = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(",");
    const bad = Object.entries(MESSAGES)
      .filter(([key, [ru, kk, en]]) => !BLANK_OK[key] && (vars(ru) !== vars(kk) || vars(ru) !== vars(en)))
      .map(([key]) => key);
    expect(bad).toEqual([]);
  });

  it("plural forms: ru has 3, en 2, kk 1", () => {
    for (const [key, [ru, kk, en]] of Object.entries(MESSAGES)) {
      if (!/(^cnt\.|\.cnt[A-Z])/.test(key)) continue; // counted words; other texts may contain "|"
      expect([key, ru.split("|").length]).toEqual([key, 3]);
      expect([key, en.split("|").length]).toEqual([key, 2]);
      expect([key, kk.split("|").length]).toEqual([key, 1]);
    }
    expect(countText("ru", "cnt.chunk", 21)).toBe("21 фрагмент");
    expect(countText("en", "cnt.chunk", 1)).toBe("1 fragment");
    expect(countText("kk", "cnt.chunk", 5)).toBe("5 фрагмент");
  });

  it("fills placeholders and falls back to Russian", () => {
    expect(translate("en", "ws.role", { role: "owner" })).toBe("Your role: owner");
    expect(translate("kk", "legal.ruOnly")).toContain("орыс");
  });
});
