import { expect, test } from "@playwright/test";
import { CONTRACT, LABOR_LIMITS } from "./fixtures";

/** Differentiator vs a legal chatbot: check *your* contract clause by clause against the law. */
test("contract review flags violating clauses and opens the article", async ({ page }, info) => {
  await page.goto("/login");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Тестовый вход (только dev)").fill(`e2e-rev-${Date.now()}@zannote.kz`);
  await page.getByTestId("dev-login").click();
  await expect(page).toHaveURL(/\/app$/);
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

  await conflicts.nth(1).getByTestId("review-cite").click();
  const viewer = page.getByTestId("viewer");
  await expect(viewer).toContainText("Статья 68");
  await expect(viewer.locator("mark.cited")).toContainText("40 часов в неделю");
  await page.screenshot({ path: info.outputPath("contract-review.png"), fullPage: true });
});

/** Users bring only their contract: the Labour Code is already in ZanNote's library. */
test("review with only the contract uses the built-in law library", async ({ page }) => {
  await page.goto("/login");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Тестовый вход (только dev)").fill(`e2e-lib-${Date.now()}@zannote.kz`);
  await page.getByTestId("dev-login").click();
  await expect(page).toHaveURL(/\/app$/);
  await page.waitForLoadState("networkidle");
  await page.getByTestId("nb-title").fill("Только договор");
  await page.getByTestId("nb-create").click();
  await expect(page).toHaveURL(/\/app\/n\//);
  await expect(page.getByTestId("library")).toContainText("Трудовой кодекс РК");

  await page.getByRole("tab", { name: "Текст" }).click();
  await page.getByTestId("src-title").fill("Трудовой договор № 17");
  await page.getByTestId("src-text").fill(CONTRACT);
  await page.getByTestId("src-add").click();
  await expect(page.locator('[data-testid="source"][data-status="ready"]')).toBeVisible({ timeout: 15_000 });

  await page.getByTestId("mode-review").click();
  await page.getByTestId("review-start").click();
  await expect(page.getByTestId("review")).toHaveAttribute("data-status", "done", { timeout: 20_000 });
  await expect(page.getByTestId("review-headline")).toHaveText("2 пункта противоречат закону");
  await page.locator('[data-testid="finding"][data-verdict="conflict"]').first().getByTestId("review-cite").click();
  await expect(page.getByTestId("viewer")).toContainText("Статья 36");
});
