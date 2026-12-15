import { expect, test } from "@playwright/test";
import { signInAdmin } from "./auth";

/** #270: read and search a law in ZanNote's own library, link to an article, come back. */
test("library: search by article number, open the article, copy a citation, back to results", async ({ page }) => {
  await signInAdmin(page);
  // a law of our own, so the test does not depend on what the library seed managed to load
  const tag = Date.now().toString(36);
  const title = `Тестовый кодекс ${tag}`;
  const text = `Глава 1. Общие положения
Статья 1. Предмет кодекса ${tag}
1. Настоящий кодекс регулирует порядок испытания библиотеки ZanNote.
Глава 6. Рабочее время
Статья 68. Нормальная продолжительность рабочего времени
1. Нормальная продолжительность рабочего времени не должна превышать 40 часов в неделю.
Статья 69. Сокращённое рабочее время
1. Для работников до восемнадцати лет устанавливается сокращённое рабочее время.`;
  const r = await page.request.post(`${process.env.API_URL ?? "http://localhost:8000"}/v1/admin/library`, {
    data: { title, summary: "Закон для проверки библиотеки.", text },
  });
  expect(r.status()).toBe(201);
  const slug = ((await r.json()) as { items: { slug: string; title: string }[] }).items.find((l) => l.title === title)!.slug;
  await expect.poll(async () => (await page.request.get(`${process.env.API_URL ?? "http://localhost:8000"}/v1/library/${slug}/text`)).status(), { timeout: 30_000 }).toBe(200);

  await page.goto("/library");
  await page.getByTestId("library-q").fill(`ст. 68`);
  await page.getByTestId("library-search").click();
  await expect(page).toHaveURL(/\/library\?q=/);
  const hit = page.getByTestId("library-hit").filter({ hasText: title });
  await expect(hit).toBeVisible();
  await hit.click();

  await expect(page).toHaveURL(new RegExp(`/library/${slug}\\?article=`));
  await expect(page.getByTestId("law-title")).toHaveText(title);
  const target = page.locator('[data-testid="law-article"][data-target="true"]');
  await expect(target).toContainText("не должна превышать 40 часов");
  await target.getByTestId("article-copy-cite").click();
  await expect(page.getByText("Цитата скопирована")).toBeVisible();

  await page.getByTestId("law-find").fill("восемнадцати");
  await expect(page.getByTestId("law-find-count")).toHaveText("Найдено фрагментов: 1");
  await expect(page.locator('[data-testid="law-article"]:visible')).toHaveCount(1);

  await page.getByTestId("law-back").click();
  await expect(page).toHaveURL(/\/library\?q=%D1%81%D1%82\.\+68|\/library\?q=ст\.\+68/);
  await expect(page.getByTestId("library-q")).toHaveValue("ст. 68");
  await expect(page.getByTestId("library-hit").filter({ hasText: title })).toBeVisible();
});
