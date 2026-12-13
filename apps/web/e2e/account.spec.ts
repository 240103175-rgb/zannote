import { expect, test } from "@playwright/test";
import { PASSWORD, registerNew } from "./auth";

/** Accounts and money: sign up, pay for Pro (test mode), cancel/resume, sign out and back in. */
test("register, upgrade to Pro, cancel and resume, log out and in", async ({ page }, info) => {
  const email = await registerNew(page, "e2e-acc");
  await page.waitForLoadState("networkidle");
  await expect(page.getByTestId("usage")).toContainText("из 3");

  await page.getByTestId("upgrade").click();
  await expect(page).toHaveURL(/\/billing\/checkout\?plan=pro/);
  await page.waitForLoadState("networkidle");
  await page.getByTestId("cc-number").fill("4242 4242 4242 4241");
  await page.getByTestId("cc-exp").fill("12/30");
  await page.getByTestId("cc-cvc").fill("123");
  await page.getByTestId("pay").click();
  await expect(page.getByTestId("pay-error")).toContainText("с ошибкой");

  await page.getByTestId("fill-test-card").click();
  await page.getByTestId("pay").click();
  await expect(page.getByTestId("success-title")).toContainText("Pro подключён");

  await page.goto("/app/account#billing");
  await expect(page.getByTestId("plan-badge")).toHaveText("Pro");
  await expect(page.getByTestId("payments")).toContainText("•••• 4242");
  await page.getByTestId("cancel-sub").click();
  await page.getByTestId("confirm-cancel").click();
  await expect(page.getByTestId("sub-status")).toContainText("Подписка отменена");
  await page.getByTestId("resume-sub").click();
  await expect(page.getByTestId("sub-status")).toContainText("Активна");
  await page.screenshot({ path: info.outputPath("account.png"), fullPage: true });

  await page.getByTestId("user-menu").click();
  await page.getByTestId("logout").click();
  await expect(page).toHaveURL(/\/$/);
  await page.goto("/app");
  await expect(page).toHaveURL(/\/login\?next=/);
  await page.waitForLoadState("networkidle");
  await page.getByTestId("auth-email").fill(email);
  await page.getByTestId("auth-password").fill("wrong-password");
  await page.getByTestId("auth-submit").click();
  await expect(page.getByTestId("auth-error")).toContainText("Неверная почта или пароль");
  await page.getByTestId("auth-password").fill(PASSWORD);
  await page.getByTestId("auth-submit").click();
  await expect(page).toHaveURL(/\/app$/);
});

test("guest picks a paid plan: sign-up leads straight to checkout", async ({ page }) => {
  await page.goto("/pricing");
  await page.waitForLoadState("networkidle");
  await page.getByTestId("checkout-team").click();
  await expect(page).toHaveURL(/\/register\?intent=team/);
  await registerNew(page, "e2e-intent", "?intent=team");
  await expect(page).toHaveURL(/\/billing\/checkout\?plan=team/);
});
