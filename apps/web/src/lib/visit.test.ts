import { describe, expect, it } from "vitest";
import { mayCount, visitTags } from "./visit";

describe("visitTags", () => {
  it("reads the UTM tags of the link", () => {
    expect(visitTags("/", "?utm_source=dm&utm_campaign=pilot&utm_content=hr")).toEqual({
      utm_source: "dm", utm_campaign: "pilot", utm_content: "hr",
    });
  });
  it("leaves a visit without tags untagged, except our public answer pages", () => {
    expect(visitTags("/", "").utm_source).toBeNull();
    expect(visitTags("/a/abc", "").utm_source).toBe("public_answer");
    expect(visitTags("/a/abc", "?utm_source=dm").utm_source).toBe("dm");
  });
  it("cuts tags to the length the API accepts", () => {
    expect(visitTags("/", "?utm_source=" + "x".repeat(200)).utm_source).toHaveLength(64);
  });
});

describe("mayCount", () => {
  it("skips automated browsers and people who opted out", () => {
    expect(mayCount({ webdriver: false })).toBe(true);
    expect(mayCount({ webdriver: true })).toBe(false);
    expect(mayCount({ globalPrivacyControl: true })).toBe(false);
  });
});
