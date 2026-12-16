import { expect, test } from "@playwright/test";
import { registerNew } from "./auth";
import { LABOR_CODE } from "./fixtures";

/** #275: one search for everything the user can open, from any page, by keyboard. */
test("Ctrl+K finds a question across notebooks and opens the notebook on its answer", async ({ page }, info) => {
  await registerNew(page, "e2e-search");
  await page.waitForLoadState("networkidle");
  const title = `Поиск ${Date.now().toString(36)}`;
  await page.getByTestId("nb-title").fill(title);
  await page.getByTestId("nb-create").click();
  await expect(page).toHaveURL(/\/app\/n\//);
  await page.waitForLoadState("networkidle");
  await page.getByRole("tab", { name: "Текст" }).click();
  await page.getByTestId("src-title").fill("Трудовой кодекс РК");
  await page.getByTestId("src-text").fill(LABOR_CODE);
  await page.getByTestId("src-add").click();
  await expect(page.getByTestId("source")).toHaveAttribute("data-status", "ready", { timeout: 15_000 });
  await page.getByTestId("question").fill("Можно ли расторгнуть трудовой договор в период временной нетрудоспособности?");
  await page.getByTestId("ask").click();
  await expect(page.getByTestId("answer").last()).toHaveAttribute("data-status", "ok");

  // from another page: the keyboard shortcut
  await page.goto("/app");
  await page.waitForLoadState("networkidle");
  await page.keyboard.press("Control+k");
  const palette = page.getByTestId("palette");
  await expect(palette).toBeVisible();
  await page.getByTestId("palette-input").fill("нетрудоспособност");
  const question = palette.locator('[data-testid="palette-item"][data-group="Вопросы"]');
  await expect(question).toHaveCount(1);
  await expect(question.locator("mark")).toHaveText("нетрудоспособност");
  await expect(palette.locator('[data-testid="palette-item"][aria-selected="true"]')).toHaveAttribute("data-group", "Вопросы");
  await page.screenshot({ path: info.outputPath("palette.png") });
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/app\/n\/[^?]+\?answer=/);
  await expect(page.locator('[data-testid="answer"][data-found="true"]')).toBeVisible();

  // the notebook itself, by its title, from the header button; Esc closes and keeps the page
  await page.getByTestId("nav-search").click();
  await page.getByTestId("palette-input").fill(title.slice(6));
  await expect(palette.locator('[data-testid="palette-item"][data-group="Блокноты"]')).toContainText(title);
  await page.keyboard.press("Escape");
  await expect(palette).toBeHidden();
  // the search is remembered on this device and can be cleared
  await page.keyboard.press("Control+k");
  await expect(palette.locator('[data-testid="palette-item"][data-group="Недавние поиски"]')).toContainText("нетрудоспособност");
  await page.getByTestId("palette-clear-recent").click();
  await expect(palette.locator('[data-group="Недавние поиски"]')).toHaveCount(0);
});

test("a guest searches too: actions and laws, no private data", async ({ page }) => {
  await page.goto("/library");
  await page.waitForLoadState("networkidle");
  await page.keyboard.press("Control+k");
  await page.getByTestId("palette-input").fill("тариф");
  const item = page.locator('[data-testid="palette-item"]', { hasText: "Тарифы" });
  await expect(item).toBeVisible();
  await item.click();
  await expect(page).toHaveURL(/\/pricing$/);
});
