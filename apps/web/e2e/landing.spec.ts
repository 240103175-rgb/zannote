import { expect, test } from "@playwright/test";

test("landing shows the contract-review demo and pricing with checkout intent", async ({ page }, info) => {
  await page.goto("/?utm_source=e2e");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Проверьте договор по закону РК");
  await expect(page.getByTestId("stamp")).toHaveAttribute("aria-label", /2 замечания/);
  await expect(page.locator("mark.cited").first()).toBeVisible();
  await expect(page.getByTestId("note-36")).toContainText("ст. 36");
  await expect(page.getByTestId("note-68")).toContainText("ст. 68");
  await expect(page.getByTestId("checkout-pro")).toBeVisible();
  await page.screenshot({ path: info.outputPath("landing.png"), fullPage: true });
});
