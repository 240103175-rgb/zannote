import { expect, test } from "@playwright/test";

test("landing shows the cited demo and pricing with checkout intent", async ({ page }, info) => {
  await page.goto("/?utm_source=e2e");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Ответ по закону РК");
  await expect(page.locator("mark.cited")).toBeVisible();
  await expect(page.getByTestId("checkout-pro")).toBeVisible();
  await page.screenshot({ path: info.outputPath("landing.png"), fullPage: true });
});
