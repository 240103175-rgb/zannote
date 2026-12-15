import { expect, test, type Page } from "@playwright/test";
import { PASSWORD, registerNew } from "./auth";

// listed in ZN_ADMINS for the e2e stack (.github/workflows/ci.yml)
const ADMIN = "e2e-admin@zannote.kz";

async function signInAdmin(page: Page): Promise<void> {
  await page.goto("/register");
  await page.waitForLoadState("networkidle");
  await page.getByTestId("auth-name").fill("Админ");
  await page.getByTestId("auth-email").fill(ADMIN);
  await page.getByTestId("auth-password").fill(PASSWORD);
  await page.getByTestId("auth-password2").fill(PASSWORD);
  await page.getByTestId("auth-submit").click();
  // a rerun against the same database: the account exists, sign in instead
  const done = await Promise.race([
    page.waitForURL(/\/app$/).then(() => true),
    page.getByTestId("auth-error").waitFor().then(() => false),
  ]);
  if (done) return;
  await page.goto("/login");
  await page.getByTestId("auth-email").fill(ADMIN);
  await page.getByTestId("auth-password").fill(PASSWORD);
  await page.getByTestId("auth-submit").click();
  await expect(page).toHaveURL(/\/app$/);
}

test("a regular user sees no admin area, only their account id", async ({ page }) => {
  await registerNew(page, "e2e-noadmin");
  await page.goto("/app/admin");
  await expect(page.getByTestId("admin-denied")).toBeVisible();
  await expect(page.getByTestId("admin-my-id")).toHaveText(/^[0-9a-f-]{36}$/);
  await expect(page.getByTestId("admin-tab-landing")).toHaveCount(0);
});

/** #265: the owner changes the site from the site — here, an announcement on the landing page. */
test("admin edits the landing page and sees it live", async ({ page }, info) => {
  await signInAdmin(page);
  await page.goto("/app/admin");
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
  await page.goto("/app/admin");
  await page.getByTestId("admin-tab-landing").click();
  await page.getByTestId("landing-announcement").fill("");
  await page.getByTestId("landing-save").click();
  await expect(page.getByText("Главная уже обновлена")).toBeVisible();
  await page.goto("/");
  await expect(page.getByTestId("announcement")).toHaveCount(0);

  await page.goto("/app/admin");
  await page.getByTestId("admin-tab-library").click();
  await expect(page.getByTestId("admin-law").first()).toBeVisible();
  await page.getByTestId("admin-tab-plans").click();
  await expect(page.getByTestId("plan-pro")).toBeVisible();
});
