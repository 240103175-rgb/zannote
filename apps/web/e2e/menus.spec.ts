import { expect, test } from "@playwright/test";
import { registerNew } from "./auth";

/** #334: secondary actions live in a «⋯» menu that works by mouse, keyboard and right-click. */
test("notebook «⋯» menu: keyboard, right-click, rename", async ({ page }) => {
  await registerNew(page, "e2e-menu");
  await page.getByTestId("nb-title").fill("Меню блокнота");
  await page.getByTestId("nb-create").click();
  await expect(page).toHaveURL(/\/app\/n\//);
  await page.goto("/app");
  await page.waitForLoadState("networkidle");

  const trigger = page.getByTestId("nb-menu");
  await expect(trigger).toHaveAttribute("aria-haspopup", "menu");
  await expect(trigger).toHaveAccessibleName(/Меню блокнота/);

  // keyboard: Enter opens and focuses the first item, arrows move and wrap, Escape returns focus
  await trigger.focus();
  await page.keyboard.press("Enter");
  await expect(trigger).toHaveAttribute("aria-expanded", "true");
  const items = page.getByRole("menuitem");
  await expect(items).toHaveText(["Открыть", "Скопировать ссылку", "Переименовать", "Удалить"]);
  await expect(items.first()).toBeFocused();
  await page.keyboard.press("ArrowUp");
  await expect(page.getByTestId("nb-delete")).toBeFocused();
  await page.keyboard.press("Home");
  await expect(items.first()).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toHaveCount(0);
  await expect(trigger).toBeFocused();

  // a click outside closes it
  await trigger.click();
  await expect(page.getByRole("menu")).toBeVisible();
  await page.locator("h1").first().click();
  await expect(page.getByRole("menu")).toHaveCount(0);

  // right-click on the row opens the same menu; rename from it
  await page.getByRole("link", { name: /Меню блокнота/ }).click({ button: "right" });
  await expect(page.getByRole("menu")).toBeVisible();
  await page.getByTestId("nb-rename").click();
  await expect(page.getByRole("dialog")).toBeVisible();

  // inside the notebook: Share stays visible, the rest is behind «⋯»
  await page.keyboard.press("Escape");
  await page.getByRole("link", { name: /Меню блокнота/ }).click();
  await expect(page.getByTestId("nb-share")).toBeVisible();
  await expect(page.getByTestId("ws-delete")).toHaveCount(0);
  await page.getByTestId("ws-menu").click();
  await expect(page.getByRole("menuitem")).toHaveText(["Переименовать", "Скопировать ссылку", "Удалить"]);
  // the trigger sits at the left edge: the menu opens rightwards instead of off-screen
  expect((await page.getByRole("menu").boundingBox())!.x).toBeGreaterThanOrEqual(0);
});

test("document «⋯» menu: review as a contract, delete", async ({ page }) => {
  await registerNew(page, "e2e-srcmenu");
  await page.getByTestId("nb-title").fill("Документы");
  await page.getByTestId("nb-create").click();
  await expect(page).toHaveURL(/\/app\/n\//);
  await page.waitForLoadState("networkidle");
  await page.getByTestId("tab-text").click();
  await page.getByTestId("src-title").fill("Договор аренды");
  await page.getByTestId("src-text").fill("Арендатор обязуется вносить плату ежемесячно до пятого числа. Срок аренды один год.");
  await page.getByTestId("src-add").click();
  const doc = page.getByTestId("source").filter({ hasText: "Договор аренды" });
  await expect(doc).toHaveAttribute("data-status", "ready", { timeout: 60_000 });

  await doc.getByTestId("src-menu").click();
  await page.getByTestId("src-review").click();
  await expect(page.getByTestId("mode-review")).toHaveAttribute("aria-selected", "true");
  await expect(page.getByTestId("review-source").locator("option:checked")).toHaveText(/Договор аренды/);

  await doc.click({ button: "right" });
  await page.getByTestId("src-delete").click();
  await page.getByTestId("src-delete-yes").click();
  await expect(page.getByTestId("source").filter({ hasText: "Договор аренды" })).toHaveCount(0);
});
