import { expect, test, type Page } from "@playwright/test";
import { registerNew } from "./auth";

/** Heights and widths of the header controls that are present on the page. */
async function sizes(page: Page): Promise<Record<string, { w: number; h: number }>> {
  const out: Record<string, { w: number; h: number }> = {};
  for (const id of ["nav-search", "user-menu", "prefs-button", "lang-switch"]) {
    const el = page.locator("header").getByTestId(id);
    if ((await el.count()) === 0) continue;
    const box = await el.boundingBox();
    if (box) out[id] = { w: Math.round(box.width), h: Math.round(box.height) };
  }
  return out;
}

/** #405: on a phone the header controls are one height and the round ones are true circles. */
test("phone header controls are one size, round buttons are circles", async ({ page }, info) => {
  await registerNew(page, "hdr");
  await page.setViewportSize({ width: 390, height: 844 });
  for (const path of ["/", "/app"]) {
    await page.goto(path);
    await expect(page.locator("header").getByTestId("user-menu")).toBeVisible();
    const s = await sizes(page);
    for (const id of ["nav-search", "user-menu", "prefs-button"]) {
      expect(s[id], `${path} ${id}`).toEqual({ w: 36, h: 36 });
    }
    expect(s["lang-switch"]?.h, `${path} lang-switch`).toBe(36);
    await page.locator("header", { has: page.getByTestId("nav-search") }).screenshot({ path: info.outputPath(`header${path.replace(/\//g, "-")}.png`) });
  }
});
