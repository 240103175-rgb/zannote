import { describe, expect, it } from "vitest";
import { fmtDate, fmtNumber } from "./format";

// #415: the result must not depend on the browser having Kazakh locale data
describe("kk formatting without browser locale data", () => {
  const d = new Date(2026, 11, 17, 14, 5);
  it("writes month names itself", () => {
    expect(fmtDate("kk-KZ", d, { day: "numeric", month: "long", year: "numeric" })).toBe("17 желтоқсан 2026");
    expect(fmtDate("kk-KZ", d, { day: "numeric", month: "short" })).toBe("17 жел.");
    expect(fmtDate("kk-KZ", d, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }, true)).toBe("17 жел., 14:05");
  });
  it("numeric dates and numbers as in Russian", () => {
    expect(fmtDate("kk-KZ", d)).toBe(d.toLocaleDateString("ru-RU"));
    expect(fmtNumber("kk-KZ", 1000)).toBe("1 000");
  });
  it("other languages unchanged", () => {
    expect(fmtDate("ru-RU", d, { day: "numeric", month: "long" })).toBe(d.toLocaleDateString("ru-RU", { day: "numeric", month: "long" }));
    expect(fmtNumber("en-GB", 1000)).toBe("1,000");
  });
});
