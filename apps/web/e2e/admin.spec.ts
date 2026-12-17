import { expect, test } from "@playwright/test";
import { ensureAdminAccount, registerNew, signInAdmin } from "./auth";

test("a regular user sees no admin area, only their account id", async ({ page }) => {
  await registerNew(page, "e2e-noadmin");
  await page.goto("/admin");
  await expect(page.getByTestId("admin-denied")).toBeVisible();
  await expect(page.getByTestId("admin-my-id")).toHaveText(/^[0-9a-f-]{36}$/);
  await expect(page.getByTestId("admin-tab-landing")).toHaveCount(0);
  // and the admin login refuses them too
  await page.goto("/admin/login");
  await page.getByTestId("admin-login-email").fill("nobody-" + Date.now() + "@zannote.kz");
  await page.getByTestId("admin-login-password").fill("wrong-password");
  await page.getByTestId("admin-login-submit").click();
  await expect(page.getByTestId("admin-login-error")).toHaveText("Неверная почта или пароль.");
});

/** #319: the admin's ordinary session is not enough; no admin link in the menu or Ctrl+K. */
test("the admin area needs its own login and is hidden from ordinary navigation", async ({ page }) => {
  await ensureAdminAccount(page);
  await page.getByTestId("user-menu").click();
  await expect(page.getByTestId("nav-admin")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.goto("/app/admin");
  await expect(page).toHaveURL(/\/admin\/login$/);
  await page.getByTestId("admin-login-email").fill("e2e-admin@zannote.kz");
  await page.getByTestId("admin-login-password").fill("E2e-password-1");
  await page.getByTestId("admin-login-submit").click();
  await expect(page).toHaveURL(/\/admin$/);
  await expect(page.getByTestId("admin-stats")).toBeVisible();
  await page.getByTestId("admin-logout").click();
  await expect(page).toHaveURL(/\/admin\/login$/);
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/admin\/login$/);
});

/** #265: the owner changes the site from the site — here, an announcement on the landing page. */
test("admin edits the landing page and sees it live", async ({ page }, info) => {
  await signInAdmin(page);
  await page.goto("/admin");
  await expect(page.getByTestId("admin-stats")).toBeVisible();
  await page.screenshot({ path: info.outputPath("admin-stats.png"), fullPage: true });

  const text = `Тест объявления ${Date.now()}`;
  await page.getByTestId("admin-tab-landing").click();
  await page.getByTestId("landing-announcement").fill(text);
  await page.getByTestId("landing-save").click();
  await expect(page.getByText("Главная уже обновлена")).toBeVisible();

  await page.goto("/");
  await expect(page.getByTestId("announcement")).toHaveText(text);

  // clean up: an empty announcement is not shown
  await page.goto("/admin");
  await page.getByTestId("admin-tab-landing").click();
  await page.getByTestId("landing-announcement").fill("");
  await page.getByTestId("landing-save").click();
  await expect(page.getByText("Главная уже обновлена")).toBeVisible();
  await page.goto("/");
  await expect(page.getByTestId("announcement")).toHaveCount(0);

  await page.goto("/admin");
  await page.getByTestId("admin-tab-library").click();
  await expect(page.getByTestId("admin-law").first()).toBeVisible();
  await page.getByTestId("admin-tab-plans").click();
  await expect(page.getByTestId("plan-pro")).toBeVisible();
});

/** #388: official law metadata is edited in the admin area, logged, and health shows real checks. */
test("admin fills in law metadata, the change is logged, health is measured", async ({ page }, info) => {
  await signInAdmin(page);
  await page.goto("/admin");
  await page.getByTestId("admin-tab-meta").click();
  const row = page.locator('[data-testid="meta-row"][data-slug="marriage-family-code"]');
  await expect(row.getByTestId("meta-missing")).toContainText("Не заполнено");
  const ref = `Кодекс РК (e2e ${Date.now()})`;
  await row.getByTestId("meta-edit").click();
  await row.getByLabel("Реквизиты акта").fill(ref);
  await row.getByTestId("meta-save").click();
  await expect(page.getByText("Сведения сохранены и записаны в журнал")).toBeVisible();
  await expect(row.getByTestId("meta-missing")).not.toContainText("реквизиты акта");
  await page.screenshot({ path: info.outputPath("admin-meta.png"), fullPage: true });

  await page.getByTestId("admin-tab-audit").click();
  const entry = page.getByTestId("audit-row").filter({ hasText: ref }).first();
  await expect(entry).toContainText("Сведения об акте");
  await expect(entry).toContainText("marriage-family-code");
  await page.screenshot({ path: info.outputPath("admin-audit.png"), fullPage: true });

  await page.getByTestId("admin-tab-health").click();
  await expect(page.getByTestId("admin-health")).toContainText("База данных");
  await expect(page.getByTestId("admin-health")).toContainText("работает");
  await expect(page.getByTestId("health-not-measured")).toContainText("Cloudflare");
  await page.screenshot({ path: info.outputPath("admin-health.png"), fullPage: true });

  // clean up: the field is empty again ("not known"), and that is logged too
  await page.getByTestId("admin-tab-meta").click();
  await row.getByTestId("meta-edit").click();
  await row.getByLabel("Реквизиты акта").fill("");
  await row.getByTestId("meta-save").click();
  await expect(row.getByTestId("meta-missing")).toContainText("реквизиты акта");
});

/** #407: publication / repeal dates and provenance are validated, logged and shown on the law page. */
test("law dates are validated, saved with their source and shown; no versions = current text only", async ({ page }, info) => {
  await signInAdmin(page);
  const api = process.env.API_URL ?? "http://localhost:8000";
  const title = `Закон о датах e2e ${Date.now()}`;
  const text = `Статья 1. Предмет\n1. Закон проверяет даты для e2e ${Date.now()}.\nСтатья 2. Действие\n1. Закон действует для проверки.`;
  const r = await page.request.post(`${api}/v1/admin/library`, { data: { title, summary: "e2e", text } });
  expect(r.status()).toBe(201);
  const slug = ((await r.json()) as { items: { slug: string; title: string }[] }).items.find((l) => l.title === title)!.slug;
  await expect.poll(async () => (await page.request.get(`${api}/v1/library/${slug}/text`)).status(), { timeout: 30_000 }).toBe(200);
  await page.goto("/admin");
  await page.getByTestId("admin-tab-meta").click();
  const row = page.locator(`[data-testid="meta-row"][data-slug="${slug}"]`);
  await row.getByTestId("meta-edit").click();
  // the repeal date is only for a repealed act
  await expect(row.getByTestId("meta-repealed")).toBeDisabled();
  await row.getByLabel("Дата принятия").fill("2011-12-26");
  await row.getByTestId("meta-published").fill("2011-12-01");
  await row.getByTestId("meta-save").click();
  await expect(page.getByText("Дата публикации раньше даты принятия.")).toBeVisible();
  const note = `adilet.zan.kz, карточка документа (e2e ${Date.now()})`;
  await row.getByTestId("meta-published").fill("2011-12-27");
  await row.getByTestId("meta-provenance").fill(note);
  await row.getByTestId("meta-save").click();
  await expect(page.getByText("Сведения сохранены и записаны в журнал")).toBeVisible();
  await page.screenshot({ path: info.outputPath("admin-meta-dates.png"), fullPage: true });

  await page.goto(`/library/${slug}`);
  const status = page.getByTestId("law-status");
  await expect(status).toContainText("Опубликован");
  await expect(status).toContainText("27 декабря 2011");
  await expect(status).toContainText(note);
  await expect(page.getByTestId("law-current-only")).toContainText("Прошлые редакции этого закона в ZanNote не загружены");

  // clean up: unknown again ("нет данных"), and that is logged too
  await page.goto("/admin");
  await page.getByTestId("admin-tab-meta").click();
  await row.getByTestId("meta-edit").click();
  await row.getByLabel("Дата принятия").fill("");
  await row.getByTestId("meta-published").fill("");
  await row.getByTestId("meta-provenance").fill("");
  await row.getByTestId("meta-save").click();
  await expect(row.getByTestId("meta-missing")).toContainText("дата публикации");
});
