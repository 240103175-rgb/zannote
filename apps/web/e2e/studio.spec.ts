import { expect, test, type Page } from "@playwright/test";
import { registerNew } from "./auth";

/** Contract Intelligence Studio (#348): the whole working loop on a real stack (fake judge). */
const LAW = `Глава 4. Трудовой договор
Статья 28. Содержание трудового договора
1. Трудовой договор должен содержать: место выполнения работы; дату начала работы.

Глава 6. Рабочее время
Статья 68. Нормальная продолжительность рабочего времени
1. Нормальная продолжительность рабочего времени не должна превышать 40 часов в неделю.
`;
const CONTRACT = `ТРУДОВОЙ ДОГОВОР № 5
1. Общие положения
1.1. Работодатель принимает работника на должность бухгалтера.
1.2. Работник обязан соблюдать трудовую дисциплину.
2. Рабочее время
2.1. Режим работы: с 09:00 до 19:00, перерыв на обед 30 минут, шестидневная рабочая неделя.
2.2. Стороны действуют добросовестно и уважают друг друга.
3. Оплата
3.1. Работнику устанавливается должностной оклад 300 000 тенге в месяц.
`;

async function openStudio(page: Page): Promise<void> {
  await registerNew(page, "e2e-studio");
  await page.waitForLoadState("networkidle");
  await page.getByTestId("nb-title").fill("Студия");
  await page.getByTestId("nb-create").click();
  await expect(page).toHaveURL(/\/app\/n\//);
  await page.waitForLoadState("networkidle");
  for (const [title, text] of [["Трудовой кодекс РК", LAW], ["Трудовой договор № 5", CONTRACT]]) {
    await page.getByRole("tab", { name: "Текст" }).click();
    await page.getByTestId("src-title").fill(title!);
    await page.getByTestId("src-text").fill(text!);
    await page.getByTestId("src-add").click();
    await expect(page.locator('[data-testid="source"][data-status="ready"]', { hasText: title! })).toBeVisible({ timeout: 15_000 });
  }
  await page.getByTestId("mode-review").click();
  await page.getByTestId("review-source").selectOption({ label: "Трудовой договор № 5" });
  await page.getByTestId("review-options").locator("summary").click();
  await page.getByTestId("review-perspective").selectOption("employee");
  await page.getByTestId("review-start").click();
  await expect(page.getByTestId("review")).toHaveAttribute("data-status", "done", { timeout: 20_000 });
  await page.getByTestId("open-studio").click();
  await expect(page).toHaveURL(/\/review\//);
  await expect(page.getByTestId("studio")).toHaveAttribute("data-status", "done");
}

test("studio: overview, arithmetic, source, edit, redline, missing provision, versions, comments, export", async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 960 });
  await openStudio(page);

  await expect(page.getByTestId("studio-title")).toHaveText("Трудовой договор № 5");
  await expect(page.getByTestId("studio-type")).toHaveValue("employment");
  await expect(page.getByTestId("studio-mode")).toContainText("Работник");
  await expect(page.getByTestId("ov-critical")).toContainText("1");
  await expect(page.getByTestId("ov-missing")).toContainText("2");

  // the schedule clause: computed by code, cited, critical
  const hours = page.locator('[data-testid="studio-item"]', { hasText: "п. 2.1" });
  await hours.click();
  const inspector = page.getByTestId("studio-inspector");
  await expect(inspector.getByTestId("in-severity")).toHaveText("Критично");
  await expect(inspector.getByTestId("studio-calcs")).toContainText("9.5 × 6 = 57");
  await expect(inspector.getByTestId("studio-calcs")).toContainText("разница 17");
  await inspector.getByTestId("studio-cite").first().click();
  await expect(page.getByTestId("studio-source")).toContainText("40 часов в неделю");
  await expect(page.getByTestId("studio-source")).toContainText("Цитата найдена");
  await page.screenshot({ path: process.env.SHOTS ? `${process.env.SHOTS}/studio.png` : info.outputPath("studio.png") });

  // own wording → redline shows exactly what changed; undo works
  await inspector.getByTestId("studio-edit").click();
  await page.getByTestId("studio-edit-text").fill("2.1. Режим работы: с 09:00 до 18:00, перерыв 1 час, пятидневная рабочая неделя.");
  await page.getByTestId("studio-edit-save").click();
  await expect(page.getByTestId("studio-status-line")).toContainText("Своя редакция");
  await page.getByTestId("studio-view-redline").click();
  await expect(page.getByTestId("studio-redline").locator("ins").first()).toBeVisible();
  await expect(page.getByTestId("studio-redline")).toContainText("18:00");
  await page.getByTestId("studio-view-doc").click();

  // a missing provision: backed by Статья 28, accepted into the draft with its placeholder
  await page.getByTestId("studio-kind").selectOption("missing");
  await expect(page.getByTestId("studio-item")).toHaveCount(2);
  await page.locator('[data-testid="studio-item"]', { hasText: "Место работы" }).click();
  await expect(inspector.getByTestId("studio-suggestion")).toContainText("[укажите адрес места работы]");
  await inspector.getByTestId("studio-accept").click();
  await expect(page.getByTestId("toast")).toBeVisible();
  await page.getByTestId("studio-view-clean").click();
  await expect(page.getByTestId("studio-clean")).toContainText("[укажите адрес места работы]");
  await expect(page.getByTestId("studio-clean")).toContainText("с 09:00 до 18:00");
  await page.getByTestId("studio-kind").selectOption("all");

  // search narrows the list
  await page.getByTestId("studio-search").fill("добросовестно");
  await expect(page.getByTestId("studio-item")).toHaveCount(1);
  await page.getByTestId("studio-search").fill("");

  // versions: one per change; restoring the original creates a new version and clears decisions
  await page.getByTestId("studio-tab-versions").click();
  await expect(page.getByTestId("version-item")).toHaveCount(3);
  await page.getByTestId("version-restore").last().click();
  await page.getByTestId("version-restore-confirm").click();
  await expect(page.getByTestId("version-item")).toHaveCount(4);
  await expect(page.getByTestId("version-item").first()).toHaveAttribute("data-kind", "restore");
  await expect(page.getByTestId("studio-clean")).not.toContainText("18:00");

  // comments and activity
  await page.getByTestId("studio-tab-comments").click();
  await page.getByTestId("comment-body").fill("Согласовать график с HR");
  await page.getByTestId("comment-send").click();
  await expect(page.getByTestId("comment")).toContainText("Согласовать график с HR");
  await page.getByTestId("studio-tab-activity").click();
  await expect(page.getByTestId("event").first()).toBeVisible();

  // export: a real file from the API
  await page.getByTestId("studio-export").click();
  const [csv] = await Promise.all([page.waitForEvent("download"), page.getByTestId("export-csv").click()]);
  expect(csv.suggestedFilename()).toMatch(/\.csv$/);
  await page.getByTestId("studio-export").click();
  const [docx] = await Promise.all([page.waitForEvent("download"), page.getByTestId("export-docx").click()]);
  expect(docx.suggestedFilename()).toMatch(/\.docx$/);

  // the contracts dashboard lists it
  await page.goto("/app/contracts");
  await expect(page.getByTestId("contract-row")).toHaveCount(1);
  await expect(page.getByTestId("contract-row")).toContainText("Трудовой договор № 5");
});

test("studio on a phone: list, document and details as tabs", async ({ page }) => {
  await openStudio(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await expect(page.getByTestId("studio")).toHaveAttribute("data-status", "done");
  await expect(page.getByTestId("studio-doc")).toBeVisible();
  await expect(page.getByTestId("studio-list")).toBeHidden();
  await page.getByTestId("studio-pane-list").click();
  await expect(page.getByTestId("studio-list")).toBeVisible();
  await page.locator('[data-testid="studio-item"]', { hasText: "п. 2.1" }).click();
  await expect(page.getByTestId("studio-inspector")).toBeVisible();
  await expect(page.getByTestId("studio-calcs")).toContainText("57");
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
});
