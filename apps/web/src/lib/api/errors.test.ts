import { describe, expect, it } from "vitest";
import { errorText, formatDate, formatKzt, safeNext } from "./client";

describe("errorText", () => {
  it("maps known API codes to Russian copy", () => {
    expect(errorText({ detail: "rate_limited" })).toContain("Подождите минуту");
    expect(errorText({ detail: "invalid_credentials" })).toBe("Неверная почта или пароль.");
  });
  it("gives a server error a short code support can look up", () => {
    expect(errorText({ detail: "internal_error", trace_id: "4bf92f3577b34da6a3ce929d0e0e4736" })).toMatch(/Ошибка на сервере.*Код: 4bf92f35\.$/);
    expect(errorText({ detail: "gemini_generate_unavailable" })).toContain("перегружена");
  });
  it("passes through unknown codes", () => {
    expect(errorText({ detail: "weird_code" })).toBe("weird_code");
  });
  it("explains validation errors by field", () => {
    expect(errorText({ detail: [{ loc: ["body", "password"], type: "string_too_short" }] })).toContain("8 символов");
    expect(errorText({ detail: [{ msg: "x" }] })).toContain("Проверьте");
  });
  it("falls back to a network message", () => {
    expect(errorText(undefined)).toContain("Не удалось");
  });
});

describe("safeNext", () => {
  it("keeps same-site paths", () => {
    expect(safeNext("/app/n/1?tab=review")).toBe("/app/n/1?tab=review");
  });
  it("rejects open redirects", () => {
    expect(safeNext("//evil.com")).toBe("/app");
    expect(safeNext("https://evil.com")).toBe("/app");
    expect(safeNext(null, "/")).toBe("/");
  });
});

describe("formatKzt", () => {
  it("groups thousands", () => {
    expect(formatKzt(14990)).toBe("14 990 ₸");
  });
});

describe("formatDate", () => {
  it("drops the trailing 'г.' so sentences can end with a full stop", () => {
    expect(formatDate("2026-12-13T10:00:00Z")).toBe("13 декабря 2026");
    expect(formatDate(null)).toBe("—");
  });
});
