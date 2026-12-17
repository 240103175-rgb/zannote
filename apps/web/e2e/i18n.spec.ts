import { expect, test } from "@playwright/test";
import { PASSWORD, registerNew } from "./auth";

/** #323: kk / ru / en from a visible switch; the choice survives a reload and follows the account. */
test("the language switch changes the page and is remembered", async ({ page }, info) => {
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("lang", "ru");
  await expect(page.getByTestId("nav-login")).toHaveText("Войти");

  await page.getByTestId("lang-kk").click();
  await expect(page.locator("html")).toHaveAttribute("lang", "kk");
  await expect(page.getByTestId("nav-login")).toHaveText("Кіру");
  await expect(page.locator("h1")).toContainText("Шартты ҚР заңы бойынша тексеріңіз");
  await page.screenshot({ path: info.outputPath("landing-kk.png") });

  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("lang", "kk");
  await expect(page.getByTestId("lang-kk")).toHaveAttribute("aria-checked", "true");

  await page.getByTestId("lang-en").click();
  await expect(page.getByTestId("nav-login")).toHaveText("Sign in");
  await expect(page.locator("h1")).toContainText("Check your contract against Kazakhstan law");
  await page.goto("/pricing");
  await expect(page.locator("h1")).toHaveText("Pricing");
  await expect(page.getByTestId("start-free")).toHaveText("Start for free");
  await page.goto("/login");
  await expect(page.getByTestId("auth-submit")).toHaveText("Sign in");

  await page.getByTestId("lang-ru").click();
  await expect(page.getByTestId("auth-submit")).toHaveText("Войти");
});

test("a signed-in user's language follows them to a new browser", async ({ page, browser }) => {
  const email = await registerNew(page, "e2e-lang");
  await page.getByTestId("lang-en").click();
  await expect(page.locator("h1")).toHaveText("Home");
  await expect(page.getByTestId("nb-create")).toHaveText("Create notebook");
  // the PATCH /v1/me with ui_lang has landed before we leave
  await expect.poll(async () => (await (await page.request.get(`${process.env.API_URL ?? "http://localhost:8000"}/v1/me`)).json()).ui_lang).toBe("en");

  const fresh = await browser.newContext();
  const p2 = await fresh.newPage();
  await p2.goto("/login");
  await expect(p2.getByTestId("auth-submit")).toHaveText("Войти");
  await p2.getByTestId("auth-email").fill(email);
  await p2.getByTestId("auth-password").fill(PASSWORD);
  await p2.getByTestId("auth-submit").click();
  await expect(p2).toHaveURL(/\/app$/);
  await expect(p2.locator("h1")).toHaveText("Home");
  await expect(p2.locator("html")).toHaveAttribute("lang", "en");
  await fresh.close();
});

/** #415: Kazakh numbers and dates do not depend on the browser's locale data (no hydration error). */
test("Kazakh pricing hydrates without errors and writes 1 000", async ({ page, context }) => {
  await context.addCookies([{ name: "zn_lang", value: "kk", url: process.env.E2E_BASE_URL ?? "http://localhost:3000" }]);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/pricing");
  await page.waitForLoadState("networkidle");
  await expect(page.locator("main")).toContainText("1 000");
  await expect(page.locator("main")).not.toContainText("1,000");
  expect(errors.filter((m) => /418|hydrat/i.test(m))).toEqual([]);
});
