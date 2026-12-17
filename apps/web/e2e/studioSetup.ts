import { expect, type Page } from "@playwright/test";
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

export async function openStudio(page: Page): Promise<void> {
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

