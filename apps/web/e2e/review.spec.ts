import { expect, test } from "@playwright/test";
import { registerNew } from "./auth";
import { CONTRACT, LABOR_LIMITS } from "./fixtures";

/** Differentiator vs a legal chatbot: check *your* contract clause by clause against the law. */
test("contract review flags violating clauses and opens the article", async ({ page }, info) => {
  await registerNew(page, "e2e-rev");
  await page.waitForLoadState("networkidle");

  await page.getByTestId("nb-title").fill("Проверка договора");
  await page.getByTestId("nb-create").click();
  await expect(page).toHaveURL(/\/app\/n\//);
  await page.waitForLoadState("networkidle");

  for (const [title, text] of [["Трудовой кодекс РК", LABOR_LIMITS], ["Трудовой договор № 17", CONTRACT]]) {
    await page.getByRole("tab", { name: "Текст" }).click();
    await page.getByTestId("src-title").fill(title!);
    await page.getByTestId("src-text").fill(text!);
    await page.getByTestId("src-add").click();
    await expect(page.locator('[data-testid="source"][data-status="ready"]', { hasText: title! })).toBeVisible({ timeout: 15_000 });
  }

  await page.getByTestId("mode-review").click();
  await expect(page).toHaveURL(/tab=review/);
  await page.getByTestId("review-source").selectOption({ label: "Трудовой договор № 17" });
  await page.getByTestId("review-start").click();

  const review = page.getByTestId("review");
  await expect(review).toHaveAttribute("data-status", "done", { timeout: 20_000 });
  await expect(page.getByTestId("review-headline")).toHaveText("2 пункта противоречат закону");
  const conflicts = page.locator('[data-testid="finding"][data-verdict="conflict"]');
  await expect(conflicts).toHaveCount(2);
  await expect(conflicts.first().locator("mark")).toHaveText("6 месяцев");
  await expect(page.locator('[data-testid="finding"][data-verdict="compliant"]')).toHaveCount(1);
  // #263: each conflict comes with a compliant rewrite; a compliant clause gets none
  await expect(conflicts.nth(1).getByTestId("review-suggestion")).toContainText("40 часов в неделю");
  await expect(page.getByTestId("review-suggestion")).toHaveCount(2);

  await conflicts.nth(1).getByTestId("review-cite").click();
  const viewer = page.getByTestId("viewer");
  await expect(viewer).toContainText("Статья 68");
  await expect(viewer.locator("mark.cited")).toContainText("40 часов в неделю");
  await page.screenshot({ path: info.outputPath("contract-review.png"), fullPage: true });
});

/** #242: a new user with only a contract gets the core laws in one click, no link hunting. */
test("contract review adds the library laws in one click and keeps the contract as the target", async ({ page }, info) => {
  await registerNew(page, "e2e-rev-lib");
  await page.waitForLoadState("networkidle");

  await page.getByTestId("nb-title").fill("Договор без законов");
  await page.getByTestId("nb-create").click();
  await expect(page).toHaveURL(/\/app\/n\//);
  await page.waitForLoadState("networkidle");

  await page.getByRole("tab", { name: "Текст" }).click();
  await page.getByTestId("src-title").fill("Трудовой договор № 17");
  await page.getByTestId("src-text").fill(CONTRACT);
  await page.getByTestId("src-add").click();
  await expect(page.locator('[data-testid="source"][data-status="ready"]', { hasText: "Трудовой договор" })).toBeVisible({ timeout: 15_000 });

  await page.getByTestId("mode-review").click();
  await expect(page).toHaveURL(/tab=review/);
  const need = page.getByTestId("review-need-laws");
  await expect(need).toBeVisible();
  await expect(page.getByTestId("review-add-library").or(page.getByTestId("review-library-preparing"))).toBeVisible({ timeout: 15_000 });

  if (await page.getByTestId("review-add-library").isVisible()) {
    await page.getByTestId("review-add-library").click();
    // whichever library laws are ready on this stack are added next to the contract
    await expect(page.locator('[data-testid="source"][data-status="ready"]').nth(1)).toBeVisible({ timeout: 15_000 });
    // the contract stays the default target, even though a library law was added after it
    await expect(page.getByTestId("review-source").locator("option:checked")).toHaveText("Трудовой договор № 17");
    await expect(page.getByTestId("review-start")).toBeEnabled();
  } else {
    // the library is still being prepared on this stack: the page says so instead of failing
    await expect(page.getByTestId("review-library-preparing")).toContainText("ещё готовятся");
  }
  await page.screenshot({ path: info.outputPath("review-library-start.png"), fullPage: true });
});
