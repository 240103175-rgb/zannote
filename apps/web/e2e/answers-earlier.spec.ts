import { expect, test } from "@playwright/test";
import { registerNew } from "./auth";

const API = process.env.API_URL ?? "http://localhost:8000";

/** #367: a notebook with more than 20 answers shows the earlier ones on request, above, in place. */
test("earlier questions load above the thread without moving the reader", async ({ page }) => {
  await registerNew(page, "e2e-earlier");
  await page.getByTestId("nb-title").fill("Длинная история");
  await page.getByTestId("nb-create").click();
  await expect(page).toHaveURL(/\/app\/n\//);
  const nb = page.url().match(/\/app\/n\/([^/?#]+)/)![1];
  await page.waitForLoadState("networkidle");
  await page.getByTestId("tab-text").click();
  await page.getByTestId("src-title").fill("Правила");
  await page.getByTestId("src-text").fill("Работник вправе на ежегодный оплачиваемый отпуск продолжительностью двадцать четыре календарных дня.");
  await page.getByTestId("src-add").click();
  await expect(page.getByTestId("source").first()).toHaveAttribute("data-status", "ready", { timeout: 60_000 });

  for (let i = 1; i <= 22; i++) {
    const r = await page.request.post(`${API}/v1/notebooks/${nb}/questions`, { data: { text: `Вопрос номер ${i} про отпуск работника?` } });
    expect(r.status(), await r.text()).toBe(201);
  }
  await page.reload();
  const answers = page.getByTestId("answer");
  await expect(answers).toHaveCount(20);
  await expect(answers.first()).toContainText("Вопрос номер 3 ");
  await expect(answers.last()).toContainText("Вопрос номер 22 ");

  const earlier = page.getByTestId("answers-earlier");
  await answers.first().scrollIntoViewIfNeeded();
  const anchor = page.locator(`[data-answer-id="${await answers.first().getAttribute("data-answer-id")}"]`);
  const y = (await anchor.boundingBox())!.y;

  await earlier.click();
  await expect(answers).toHaveCount(22);
  await expect(answers.first()).toContainText("Вопрос номер 1 ");
  await expect(earlier).toHaveCount(0); // nothing older left
  // the answer the reader was on did not jump away
  expect(Math.abs((await anchor.boundingBox())!.y - y)).toBeLessThan(40);
});
