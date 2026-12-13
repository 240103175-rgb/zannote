import { describe, expect, it } from "vitest";
import { cardBrand, formatCard, luhnValid, validExpiry } from "./card";

describe("card helpers", () => {
  it("checks the Luhn digit", () => {
    expect(luhnValid("4242424242424242")).toBe(true);
    expect(luhnValid("4242424242424241")).toBe(false);
    expect(luhnValid("1234")).toBe(false);
  });
  it("groups digits by four", () => {
    expect(formatCard("4242abc4242424242424242")).toBe("4242 4242 4242 4242 424");
  });
  it("detects the brand", () => {
    expect(cardBrand("4242")).toBe("VISA");
    expect(cardBrand("5555")).toBe("MASTERCARD");
    expect(cardBrand("9999")).toBeNull();
  });
  it("rejects past and malformed expiry dates", () => {
    const now = new Date(2026, 11, 13);
    expect(validExpiry("12/26", now)).toBe(true);
    expect(validExpiry("11/26", now)).toBe(false);
    expect(validExpiry("13/30", now)).toBe(false);
    expect(validExpiry("1230", now)).toBe(false);
  });
});
