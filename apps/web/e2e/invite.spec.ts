import { expect, test } from "@playwright/test";
import { PASSWORD, registerNew } from "./auth";

/** Team growth loop: an owner shares a notebook; a guest opens the invite, signs up and lands in it. */
test("guest opens an invite link, registers and joins the notebook", async ({ page, browser }) => {
  await registerNew(page, "e2e-owner");
  await page.waitForLoadState("networkidle");
  await page.getByTestId("nb-title").fill("Общий блокнот");
  await page.getByTestId("nb-create").click();
  await expect(page).toHaveURL(/\/app\/n\//);
  const notebookUrl = page.url();
  await page.waitForLoadState("networkidle");

  await page.getByTestId("nb-share").click();
  await page.getByTestId("share-create").click();
  const link = page.getByTestId("share-link").first().getByRole("button").first();
  const token = /\/join\/([\w-]+)$/.exec((await link.getAttribute("title")) ?? "")?.[1];
  expect(token).toBeTruthy();

  const guest = await (await browser.newContext()).newPage();
  await guest.goto(`/join/${token}`);
  await expect(guest).toHaveURL(/\/register\?next=/);
  await expect(guest.getByTestId("invite-note")).toContainText("пригласили");
  await guest.waitForLoadState("networkidle");
  await guest.getByTestId("auth-name").fill("Гость");
  await guest.getByTestId("auth-email").fill(`e2e-guest-${Date.now()}@zannote.kz`);
  await guest.getByTestId("auth-password").fill(PASSWORD);
  await guest.getByTestId("auth-password2").fill(PASSWORD);
  await guest.getByTestId("auth-submit").click();
  await expect(guest).toHaveURL(new URL(notebookUrl).pathname);
  await guest.close();
});

test("a revoked or unknown invite explains what to do", async ({ page }) => {
  await registerNew(page, "e2e-lost");
  await page.goto("/join/not-a-real-token");
  await expect(page.getByTestId("join-error")).toContainText("недействительна");
});
