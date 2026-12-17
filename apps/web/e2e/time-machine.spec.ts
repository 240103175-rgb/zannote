import { expect, test } from "@playwright/test";
import { registerNew } from "./auth";

/** #398: the contract's own dates, compared with the date a cited article was last amended. */
const LAW = `Глава 6. Рабочее время
Статья 68. Нормальная продолжительность рабочего времени
Сноска. Статья 68 с изменениями, внесенными Законом РК от 30.06.2026.
1. Нормальная продолжительность рабочего времени не должна превышать 40 часов в неделю.`;

const CONTRACT = `ТРУДОВОЙ ДОГОВОР № 21
г. Алматы «12» марта 2026 г.
1. Рабочее время
1.1. Продолжительность рабочего времени работника составляет 48 часов в неделю.
1.2. Работник приступает к работе с 01.04.2026.`;

test("the studio shows the contract's dates and an article amended after signing", async ({ page }, info) => {
  await registerNew(page, "e2e-tm");
  await page.waitForLoadState("networkidle");
  await page.getByTestId("nb-title").fill("Даты договора");
  await page.getByTestId("nb-create").click();
  await expect(page).toHaveURL(/\/app\/n\//);
  await page.waitForLoadState("networkidle");
  for (const [title, text] of [["Трудовой кодекс РК", LAW], ["Трудовой договор № 21", CONTRACT]]) {
    await page.getByRole("tab", { name: "Текст" }).click();
    await page.getByTestId("src-title").fill(title!);
    await page.getByTestId("src-text").fill(text!);
    await page.getByTestId("src-add").click();
    await expect(page.locator('[data-testid="source"][data-status="ready"]', { hasText: title! })).toBeVisible({ timeout: 15_000 });
  }
  await page.getByTestId("mode-review").click();
  await page.getByTestId("review-source").selectOption({ label: "Трудовой договор № 21" });
  await page.getByTestId("review-start").click();
  await expect(page).toHaveURL(/\/review\//, { timeout: 25_000 });
  await expect(page.getByTestId("studio")).toHaveAttribute("data-status", "done");

  // the dates written in the contract, read from its text
  await expect(page.getByTestId("studio-signed-on")).toHaveText("12 марта 2026 г.");
  await expect(page.getByTestId("studio-starts-on")).toHaveText("1 апреля 2026 г.");

  // Article 68 was amended on 30.06.2026, after the contract's date: the studio says so
  await page.getByTestId("studio-item").filter({ hasText: "48 часов" }).click();
  await page.getByTestId("studio-cite").first().click();
  const law = page.getByTestId("studio-source");
  await expect(law.getByTestId("law-article")).toContainText("Статья 68");
  await expect(law.getByTestId("amended-after-signing")).toContainText("после даты договора (12 марта 2026 г.)");
  await expect(law.getByTestId("amended-after-signing")).toContainText("adilet.zan.kz");
  await page.screenshot({ path: info.outputPath("time-machine.png"), fullPage: true });
});
