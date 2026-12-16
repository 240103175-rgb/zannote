import { expect, test } from "@playwright/test";
import { registerNew } from "./auth";
import { CONTRACT, LABOR_LIMITS } from "./fixtures";

/** #290: the home page shows what still needs a decision and leads straight to the clause. */
test("home shows unresolved findings and recent activity, and links to the clause", async ({ page }, info) => {
  await registerNew(page, "e2e-home");
  await page.waitForLoadState("networkidle");
  await expect(page.getByRole("heading", { level: 1, name: "Главная" })).toBeVisible();
  await expect(page.getByTestId("activity")).toContainText("Здесь появятся");

  await page.getByTestId("nb-title").fill("Кадровые договоры");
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

  await page.goto("/app");
  const attention = page.getByTestId("attention");
  await expect(attention.getByTestId("attention-lead")).toHaveText(/^Не разобрано: 2 нарушения/);
  const conflicts = attention.locator('[data-testid="attention-item"][data-verdict="conflict"]');
  await expect(conflicts).toHaveCount(2);
  await expect(conflicts.first()).toContainText("Трудовой договор № 17");
  await expect(page.getByTestId("home-summary")).toHaveText("1 блокнот · 2 документа · 0 вопросов · 1 проверка");
  const activity = page.getByTestId("activity-item");
  await expect(activity.first()).toHaveAttribute("data-kind", "review");
  await expect(page.locator('[data-testid="activity-item"][data-kind="source"]')).toHaveCount(2);
  // nothing sticks out sideways, on a phone too
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: info.outputPath("home-dashboard.png"), fullPage: true });

  // the link opens the review filtered to open conflicts and marks the clause
  const hours = conflicts.filter({ hasText: "п. 3.1" });
  await hours.click();
  await expect(page).toHaveURL(/tab=review.*show=conflict&status=open&finding=/);
  await expect(page.getByTestId("review")).toHaveAttribute("data-status", "done");
  await expect(page.getByTestId("finding")).toHaveCount(2);
  const found = page.locator('[data-testid="finding"][data-found="true"]');
  await expect(found).toContainText("48 часов");
  await found.getByTestId("finding-accept").click();
  await expect(page.getByTestId("finding")).toHaveCount(1);

  // a decision takes it off the home page; «Назад» returns there
  await page.goBack();
  await expect(page).toHaveURL(/\/app$/);
  await expect(page.getByTestId("attention-lead")).toHaveText(/^Не разобрано: 1 нарушение/);
  await expect(page.locator('[data-testid="attention-item"][data-verdict="conflict"]')).toHaveCount(1);
});
