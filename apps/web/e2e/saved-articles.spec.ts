import { expect, test } from "@playwright/test";
import { registerNew, signInAdmin } from "./auth";

const API = process.env.API_URL ?? "http://localhost:8000";

/** #294: save a law article, find it on the shelf and the home page, keep a note, undo a removal. */
test("saved articles: save, note, open from the shelf, remove and undo", async ({ page }, info) => {
  // a law of our own, so the test does not depend on what the library seed managed to load
  await signInAdmin(page);
  const tag = Date.now().toString(36);
  const title = `Кодекс закладок ${tag}`;
  const text = `Глава 1. Общие положения
Статья 1. Предмет ${tag}
1. Настоящий кодекс проверяет сохранённые статьи.
Глава 2. Отпуск
Статья 88. Ежегодный оплачиваемый отпуск
1. Работникам предоставляется ежегодный оплачиваемый трудовой отпуск продолжительностью двадцать четыре календарных дня.`;
  const r = await page.request.post(`${API}/v1/admin/library`, { data: { title, summary: "Для проверки закладок.", text } });
  expect(r.status()).toBe(201);
  const slug = ((await r.json()) as { items: { slug: string; title: string }[] }).items.find((l) => l.title === title)!.slug;
  await expect.poll(async () => (await page.request.get(`${API}/v1/library/${slug}/text`)).status(), { timeout: 30_000 }).toBe(200);

  // a reader signs up and keeps article 88
  await page.context().clearCookies();
  await page.evaluate(() => localStorage.clear());
  await registerNew(page, "e2e-saved");
  await page.goto(`/library/${slug}`);
  const art = page.getByTestId("law-article").filter({ hasText: "Статья 88" });
  await art.hover();
  await art.getByTestId("article-save").click();
  await expect(page.getByText("Статья сохранена")).toBeVisible();
  await expect(art.getByTestId("article-save")).toHaveAttribute("data-saved", "true");
  await page.reload();
  await expect(art.getByTestId("article-save")).toHaveAttribute("aria-pressed", "true");

  // the shelf: a note survives a reload, the link opens the article and «Назад» returns
  await page.getByTestId("saved-link").click();
  await expect(page).toHaveURL(/\/library\/saved$/);
  const item = page.getByTestId("saved-item").filter({ hasText: "Статья 88" });
  await expect(item).toContainText("двадцать четыре календарных дня");
  await item.getByTestId("saved-note-edit").click();
  await item.getByTestId("saved-note-input").fill("Для заявления на отпуск");
  await item.getByTestId("saved-note-save").click();
  await expect(item.getByTestId("saved-note")).toHaveText("Для заявления на отпуск");
  await page.reload();
  await expect(page.getByTestId("saved-note")).toHaveText("Для заявления на отпуск");
  await page.screenshot({ path: info.outputPath("saved-articles.png"), fullPage: true });
  await page.getByTestId("saved-open").click();
  await expect(page).toHaveURL(new RegExp(`/library/${slug}\\?article=`));
  await expect(page.locator('[data-testid="law-article"][data-target="true"]')).toContainText("Статья 88");
  await expect(page.getByTestId("law-back")).toHaveText("← К сохранённым статьям");
  await page.getByTestId("law-back").click();
  await expect(page).toHaveURL(/\/library\/saved$/);

  // the home page shows it, with the note
  await page.goto("/app");
  await expect(page.getByTestId("home-saved-item").first()).toContainText("Статья 88");
  await expect(page.getByTestId("home-saved-item").first()).toContainText("Для заявления на отпуск");

  // remove, then undo: the note comes back too
  await page.getByTestId("home-saved-all").click();
  await page.getByTestId("saved-remove").click();
  await expect(page.getByTestId("saved-removed")).toBeVisible();
  await page.getByTestId("saved-undo").click();
  await expect(page.getByTestId("saved-note")).toHaveText("Для заявления на отпуск");
  await page.reload();
  await expect(page.getByTestId("saved-item")).toHaveCount(1);
});
