import { expect, test } from "@playwright/test";
import { registerNew } from "./auth";
import { CONTRACT, LABOR_LIMITS } from "./fixtures";

/** Display preferences persist per browser and apply before paint; review report prints cleanly. */
test("theme and decorations are remembered across pages", async ({ page }) => {
  await page.goto("/pricing");
  await page.waitForLoadState("networkidle");
  await page.getByTestId("prefs-button").click();
  await page.getByTestId("theme-dark").click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");

  await page.goto("/login");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark"); // set by the inline boot script
  const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(bg).toBe("rgb(8, 18, 15)"); // #301: forest-black canvas

  await page.getByTestId("prefs-button").click();
  await page.getByTestId("theme-light").click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await page.getByTestId("theme-system").click();
  await expect(page.locator("html")).not.toHaveAttribute("data-theme", /.+/);
});

test("snow and garland can be switched off in the New Year season", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-20T12:00:00+05:00"));
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  await expect(page.getByTestId("garland")).toBeVisible();
  await page.getByTestId("prefs-button").click();
  await page.getByTestId("pref-garland").setChecked(false, { force: true });
  await page.getByTestId("pref-snow").setChecked(false, { force: true });
  await expect(page.getByTestId("garland")).toHaveCount(0);
  await expect(page.getByTestId("snowfall")).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId("garland")).toHaveCount(0);
});

test("the contract report prints without the app controls", async ({ page }, info) => {
  await registerNew(page, "e2e-print");
  await page.waitForLoadState("networkidle");
  await page.getByTestId("nb-title").fill("Печать отчёта");
  await page.getByTestId("nb-create").click();
  await expect(page).toHaveURL(/\/app\/n\//);
  await page.waitForLoadState("networkidle");
  for (const [title, text] of [["Трудовой кодекс РК", LABOR_LIMITS], ["Трудовой договор", CONTRACT]]) {
    await page.getByRole("tab", { name: "Текст" }).click();
    await page.getByTestId("src-title").fill(title);
    await page.getByTestId("src-text").fill(text);
    await page.getByTestId("src-add").click();
    await expect(page.getByTestId("source").last()).toHaveAttribute("data-status", "ready", { timeout: 15_000 });
  }
  await page.getByTestId("mode-review").click();
  await page.getByRole("button", { name: "Проверить договор" }).click();
  // #364: the report lives in the studio; printing it hides the app's controls
  await expect(page).toHaveURL(/\/review\//, { timeout: 25_000 });
  await expect(page.getByTestId("ov-conflict")).toContainText("2"); // the contract, not the law
  await expect(page.getByTestId("studio-export")).toBeVisible();

  await page.emulateMedia({ media: "print" });
  await expect(page.getByTestId("studio-export")).toBeHidden(); // buttons are not printed
  await page.screenshot({ path: info.outputPath("review-print.png"), fullPage: true });
});

/** #344: on the dark landing header the popover's unselected theme options stay readable. */
test("theme options in the settings popover are readable on the dark landing header", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Настройки оформления" }).click();
  const dark = page.getByTestId("theme-dark");
  await expect(dark).toBeVisible();
  // not the near-white text the dark header gives its own language switch
  expect(await dark.evaluate((el) => getComputedStyle(el).color)).not.toBe("rgb(207, 227, 217)");
  expect(await page.getByTestId("lang-kk").evaluate((el) => getComputedStyle(el).color)).toBe("rgb(207, 227, 217)");
});
