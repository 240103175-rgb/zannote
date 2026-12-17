import { expect, test } from "@playwright/test";
import { registerNew } from "./auth";
import { CONTRACT, LABOR_LIMITS } from "./fixtures";

/**
 * Design-review D1 (#364: in the studio): on a phone a tapped citation must bring the cited
 * paragraph on screen, and closing the provision must leave the reader where they were.
 */
test("on a phone a tapped citation shows the cited paragraph and closing keeps the place", async ({ page }) => {
  test.setTimeout(90_000);
  await registerNew(page, "e2e-mob");
  await page.waitForLoadState("networkidle");
  await page.getByTestId("nb-title").fill("Договор на телефоне");
  await page.getByTestId("nb-create").click();
  await expect(page).toHaveURL(/\/app\/n\//);
  await page.waitForLoadState("networkidle");
  for (const [title, text] of [["Трудовой кодекс РК", LABOR_LIMITS], ["Трудовой договор № 17", CONTRACT]]) {
    // on a phone the add-document form folds away once the notebook has a document
    const open = page.getByTestId("src-open");
    if (await open.isVisible()) await open.click();
    await page.getByRole("tab", { name: "Текст" }).click();
    await page.getByTestId("src-title").fill(title!);
    await page.getByTestId("src-text").fill(text!);
    await page.getByTestId("src-add").click();
    await expect(page.locator('[data-testid="source"][data-status="ready"]', { hasText: title! })).toBeVisible({ timeout: 15_000 });
  }
  await page.getByTestId("mode-review").click();
  await page.getByTestId("review-source").selectOption({ label: "Трудовой договор № 17" });
  await page.getByTestId("review-start").click();
  // #364: the finished review opens the studio; on a phone the inspector is its own pane
  await expect(page).toHaveURL(/\/review\//, { timeout: 25_000 });
  await expect(page.getByTestId("studio")).toHaveAttribute("data-status", "done");
  if (await page.getByTestId("studio-pane-list").isVisible()) await page.getByTestId("studio-pane-list").click();
  await page.getByTestId("studio-item").filter({ hasText: "48 часов" }).click();
  const cite = page.getByTestId("studio-cite").first();
  await cite.scrollIntoViewIfNeeded();
  await cite.click();
  const law = page.getByTestId("studio-source");
  await expect(law.getByTestId("law-cited")).toContainText("40 часов");
  await expect(law.getByTestId("law-cited")).toBeInViewport();

  await law.getByTestId("law-close").click();
  await expect(cite).toBeInViewport();
});
