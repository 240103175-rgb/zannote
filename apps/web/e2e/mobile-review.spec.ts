import { expect, test } from "@playwright/test";
import { registerNew } from "./auth";
import { CONTRACT, LABOR_LIMITS } from "./fixtures";

/**
 * Design-review D1: on a phone the panes stack and the source viewer sits below the whole report.
 * Tapping a citation must bring the article on screen, and «Закрыть» must return to the report.
 */
test("on a phone a tapped citation scrolls the article into view and back", async ({ page }) => {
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
  await expect(page.getByTestId("review")).toHaveAttribute("data-status", "done", { timeout: 20_000 });

  const cite = page.locator('[data-testid="finding"][data-verdict="conflict"]').first().getByTestId("review-cite");
  await cite.scrollIntoViewIfNeeded();
  await cite.click();
  const viewer = page.getByTestId("viewer");
  await expect(viewer.locator("mark.cited")).toContainText("три месяца");
  await expect(viewer.locator("mark.cited")).toBeInViewport();

  await viewer.getByRole("button", { name: "Закрыть" }).click();
  await expect(cite).toBeInViewport();
});
