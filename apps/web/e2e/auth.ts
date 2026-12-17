import { expect, type Page } from "@playwright/test";

export const PASSWORD = "E2e-password-1";

/** Sign up a fresh user through the real registration form; lands on /app. */
export async function registerNew(page: Page, prefix: string, next = "", domain = "zannote.kz"): Promise<string> {
  const email = `${prefix}-${Date.now()}-${Math.floor(Math.random() * 1e4)}@${domain}`;
  await page.goto(`/register${next}`);
  await page.waitForLoadState("networkidle");
  await page.getByTestId("auth-name").fill("E2E Тест");
  await page.getByTestId("auth-email").fill(email);
  await page.getByTestId("auth-password").fill(PASSWORD);
  await page.getByTestId("auth-password2").fill(PASSWORD);
  await page.getByTestId("auth-submit").click();
  if (!next) await expect(page).toHaveURL(/\/app$/);
  return email;
}

// listed in ZN_ADMINS for the e2e stack (.github/workflows/ci.yml)
export const ADMIN = "e2e-admin@zannote.kz";

/** The admin account (ordinary session) plus the separate admin login (#319) on /admin/login. */
export async function signInAdmin(page: Page): Promise<void> {
  await ensureAdminAccount(page);
  await page.goto("/admin/login");
  await page.waitForLoadState("networkidle");
  await page.getByTestId("admin-login-email").fill(ADMIN);
  await page.getByTestId("admin-login-password").fill(PASSWORD);
  await page.getByTestId("admin-login-submit").click();
  await expect(page).toHaveURL(/\/admin$/);
}

/** Only the ordinary session of the admin account — no admin login yet. */
export async function ensureAdminAccount(page: Page): Promise<void> {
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

