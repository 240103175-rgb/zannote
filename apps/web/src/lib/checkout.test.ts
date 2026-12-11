import { describe, expect, it } from "vitest";
import { safeCheckoutUrl } from "./checkout";

const origin = "https://zannote.kz";

describe("safeCheckoutUrl", () => {
  it("allows Polar hosted checkout and our own fake checkout", () => {
    expect(safeCheckoutUrl("https://polar.sh/checkout/abc", origin)).toBe("https://polar.sh/checkout/abc");
    expect(safeCheckoutUrl("https://sandbox.polar.sh/checkout/abc", origin)).toBe("https://sandbox.polar.sh/checkout/abc");
    expect(safeCheckoutUrl("https://zannote.kz/billing/fake-checkout?plan=pro", origin)).toContain("/billing/fake-checkout");
  });

  it("rejects other hosts, look-alikes and javascript: URLs", () => {
    expect(safeCheckoutUrl("https://evil.example/polar.sh", origin)).toBeNull();
    expect(safeCheckoutUrl("https://polar.sh.evil.example/x", origin)).toBeNull();
    expect(safeCheckoutUrl("http://polar.sh/checkout", origin)).toBeNull();
    expect(safeCheckoutUrl("javascript:alert(1)", origin)).toBeNull();
  });
});
