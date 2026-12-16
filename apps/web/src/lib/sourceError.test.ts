import { describe, expect, it } from "vitest";
import { sourceError } from "./sourceError";

describe("sourceError", () => {
  it("does not blame the user's link when our model provider refuses us (#208)", () => {
    const msg = sourceError("llm_http_403:API_KEY_SERVICE_BLOCKED");
    expect(msg).toMatch(/на нашей стороне/);
    expect(msg).not.toMatch(/Сайт с документом/);
  });
  it("keeps the 404 hint for adilet links", () => {
    expect(sourceError("fetch_http_404")).toMatch(/не найден/);
  });
  it("explains a refused link and an endless redirect in words, not as a raw code (#332)", () => {
    expect(sourceError("private_address")).not.toMatch(/private_address/);
    expect(sourceError("too_many_redirects")).toMatch(/Сайт с документом/);
  });
});
