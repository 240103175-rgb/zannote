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

test("the first Tab offers a skip link to the page content", async ({ page }) => {
  await page.goto("/pricing");
  await page.waitForLoadState("networkidle");
  await page.keyboard.press("Tab");
  const skip = page.getByRole("link", { name: "Перейти к содержанию" });
  await expect(skip).toBeFocused();
  await expect(skip).toBeInViewport();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/#main$/);
  await expect(page.locator("main#main")).toBeInViewport();
});
