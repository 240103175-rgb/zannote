import { expect, test } from "@playwright/test";
import { signInAdmin } from "./auth";

const API = process.env.API_URL ?? "http://localhost:8000";

/** #369: canonical URLs, structured data and laws in the sitemap. */
test("landing declares itself canonical and describes the organization", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", /^https?:\/\/[^/]+\/?$/);
  const ld = JSON.parse(await page.locator('script[type="application/ld+json"]').first().textContent() ?? "{}");
  expect(ld["@graph"].map((n: { "@type": string }) => n["@type"])).toEqual(["Organization", "WebSite"]);
});

test("a law page is Legislation with one canonical URL, and the sitemap lists it", async ({ page }) => {
  await signInAdmin(page);
  const tag = Date.now().toString(36);
  const title = `Кодекс для поиска ${tag}`;
  const r = await page.request.post(`${API}/v1/admin/library`, {
    data: { title, summary: "Закон для проверки SEO.", text: `Глава 1. Общие положения\nСтатья 1. Предмет ${tag}\n1. Настоящий кодекс проверяет страницу закона.` },
  });
  expect(r.status()).toBe(201);
  const slug = ((await r.json()) as { items: { slug: string; title: string }[] }).items.find((l) => l.title === title)!.slug;
  await expect.poll(async () => (await page.request.get(`${API}/v1/library/${slug}/text`)).status(), { timeout: 30_000 }).toBe(200);

  await page.goto(`/library/${slug}?article=1&from=/library?q=x`);
  await expect(page.getByTestId("law-title")).toHaveText(title);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", new RegExp(`/library/${slug}$`));
  const ld = JSON.parse(await page.locator('script[type="application/ld+json"]').first().textContent() ?? "{}");
  expect(ld).toMatchObject({ "@type": "Legislation", name: title, legislationJurisdiction: "KZ" });

  await expect.poll(async () => (await (await page.request.get("/sitemap.xml")).text()).includes(`/library/${slug}</loc>`), { timeout: 30_000 }).toBe(true);
});
