import { describe, expect, it } from "vitest";
import { errorText } from "./client";

describe("errorText", () => {
  it("maps known API codes to Russian copy", () => {
    expect(errorText({ detail: "rate_limited" })).toContain("Подождите минуту");
  });
  it("passes through unknown codes", () => {
    expect(errorText({ detail: "weird_code" })).toBe("weird_code");
  });
  it("handles validation errors without detail string", () => {
    expect(errorText({ detail: [{ msg: "x" }] })).toContain("Не удалось");
  });
});
