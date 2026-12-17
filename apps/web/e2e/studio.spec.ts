import { expect, test } from "@playwright/test";
import { openStudio } from "./studioSetup";

test("studio: overview, arithmetic, source, edit, redline, missing provision, versions, comments, export", async ({ page }, info) => {
  test.setTimeout(90_000);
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
  // the menu closes when the page shifts under it (the activity list still loading): retry the open
  const download = async (id: string) => {
    let file = "";
    await expect(async () => {
      if (!(await page.getByTestId(id).isVisible())) await page.getByTestId("studio-export").click();
      const [d] = await Promise.all([page.waitForEvent("download", { timeout: 5_000 }), page.getByTestId(id).click({ timeout: 2_000 })]);
      file = d.suggestedFilename();
    }).toPass({ timeout: 30_000 });
    return file;
  };
  expect(await download("export-csv")).toMatch(/\.csv$/);
  expect(await download("export-docx")).toMatch(/\.docx$/);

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
