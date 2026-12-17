import { expect, test } from "@playwright/test";

/** #396: on the landing article cards the highlighted words stay dark ink in both themes. */
for (const theme of ["light", "dark"]) {
  test(`card highlights are readable in the ${theme} theme`, async ({ page }) => {
    await page.goto("/");
    await page.evaluate((t) => document.documentElement.setAttribute("data-theme", t), theme);
    const marks = page.locator('[class*="ContractSheet_card"] mark.cited');
    await expect(marks.first()).toBeAttached();
    const colors = await marks.evaluateAll((els) => els.map((e) => getComputedStyle(e).color));
    expect(colors.length).toBeGreaterThan(0);
    for (const c of colors) {
      const [r, g, b] = (c.match(/\d+/g) ?? []).map(Number);
      // relative luminance of the ink must be low: dark text on the yellow marker
      expect(0.2126 * r + 0.7152 * g + 0.0722 * b, c).toBeLessThan(90);
    }
  });
}
