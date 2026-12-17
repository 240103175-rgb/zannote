import { expect, test } from "@playwright/test";
import { signInAdmin } from "./auth";
import { expectNoRussian, setLangCookie } from "./lang";

const API = process.env.API_URL ?? "http://localhost:8000";

/** #384: on kk / en pages a law shows no Russian of ZanNote's own; the law text stays Russian, marked so. */
for (const [lang, labour, preamble] of [
  ["en", "Labour Code of the Republic of Kazakhstan", "Preamble"],
  ["kk", "Қазақстан Республикасының Еңбек кодексі", "Кіріспе"],
] as const) {
  test(`library and a law page in ${lang}`, async ({ page }) => {
    await signInAdmin(page);
    const tag = Date.now().toString(36);
    const title = `Закон для языков ${tag}`;
    const r = await page.request.post(`${API}/v1/admin/library`, {
      // a preamble long enough for the parser to keep it as its own fragment
      data: { title, summary: "Проверка языков.", text: `Внимание пользователей ${tag}! ${"Настоящий закон определяет порядок проверки перевода страниц библиотеки. ".repeat(6)}\nСтатья 1. Предмет\n1. Настоящий закон проверяет перевод страницы.` },
    });
    expect(r.status()).toBe(201);
    const slug = ((await r.json()) as { items: { slug: string; title: string }[] }).items.find((l) => l.title === title)!.slug;
    await expect.poll(async () => (await page.request.get(`${API}/v1/library/${slug}/text`)).status(), { timeout: 30_000 }).toBe(200);
    // read as a guest: the admin's own name in the header is user data, not interface text
    await page.context().clearCookies();
    await setLangCookie(page, lang);

    // the catalogue names are ours, so they follow the interface (ready or still being prepared)
    await page.goto("/library");
    await expect(page.getByText(labour, { exact: true }).first()).toBeVisible();
    await expectNoRussian(page, lang, "library");

    // a law an admin added keeps its Russian title, marked as Russian; the parser's label is translated
    await page.goto(`/library/${slug}`);
    await expect(page.getByTestId("law-title")).toHaveText(title);
    await expect(page.getByTestId("law-title")).toHaveAttribute("lang", "ru");
    await expect(page.locator("[data-article]").first()).toContainText(preamble);
    await expect(page.locator("[data-text]").first()).toHaveAttribute("lang", "ru");
    await expectNoRussian(page, lang, "law page");
  });
}
