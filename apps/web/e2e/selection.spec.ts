import { expect, test } from "@playwright/test";
import { registerNew } from "./auth";

const userSelect = (el: Element) => getComputedStyle(el).userSelect || getComputedStyle(el).webkitUserSelect;

/** #321: a stray drag or double-click does not paint the dashboard blue; content stays copyable. */
test("controls and card links are not selectable, content text is", async ({ page }) => {
  await registerNew(page, "e2e-sel");
  await page.getByTestId("nb-title").fill("Блокнот для выделения");
  await page.getByTestId("nb-create").click();
  await expect(page).toHaveURL(/\/app\/n\//);
  await page.goto("/app");
  await page.waitForLoadState("networkidle");

  for (const sel of ['[data-testid="nb-create"]', '[data-testid="nb-menu"]', '[data-testid="user-menu"]', "header"]) {
    expect(await page.locator(sel).first().evaluate(userSelect), sel).toBe("none");
  }
  const row = page.getByRole("link", { name: /Блокнот для выделения/ });
  expect(await row.evaluate(userSelect)).toBe("none");

  // a drag across the list selects none of it
  const box = (await page.getByTestId("nb-menu").boundingBox())!;
  await page.mouse.move(5, box.y - 120);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width, box.y + box.height, { steps: 8 });
  await page.mouse.up();
  const picked = await page.evaluate(() => window.getSelection()?.toString() ?? "");
  expect(picked).not.toContain("Удалить");
  expect(picked).not.toContain("Переименовать");
  expect(picked).not.toContain("Блокнот для выделения");

  // legal text is still selectable and copyable
  await page.goto("/terms");
  const para = page.locator("main p").first();
  expect(await para.evaluate(userSelect)).not.toBe("none");
  await para.click({ clickCount: 3 });
  expect((await page.evaluate(() => window.getSelection()?.toString() ?? "")).trim().length).toBeGreaterThan(10);
});

/** #321 follow-up: a drag across the landing hero highlights nothing; a law's text still copies. */
test("the landing page does not highlight on a stray drag", async ({ page }) => {
  await page.goto("/");
  const h1 = page.locator("h1").first();
  const box = (await h1.boundingBox())!;
  await page.mouse.move(box.x + 4, box.y + 4);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width, box.y + box.height + 200, { steps: 10 });
  await page.mouse.up();
  expect(await page.evaluate(() => window.getSelection()?.toString() ?? "")).toBe("");
  await h1.dblclick();
  expect(await page.evaluate(() => window.getSelection()?.toString() ?? "")).toBe("");

  await page.goto("/pricing");
  await page.locator("h1").dblclick();
  expect(await page.evaluate(() => window.getSelection()?.toString() ?? "")).toBe("");
});

/** #394: with reduced motion the hero panels do not slide on hover or on scroll. */
test("reduced motion turns off the hero panel transitions", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const panels = page.locator('[class*="HeroPanels_panel"]');
  await expect(panels.first()).toBeVisible();
  const durations = await panels.evaluateAll((els) => els.map((e) => getComputedStyle(e).transitionDuration));
  expect(durations.length).toBeGreaterThan(0);
  for (const d of durations) expect(d.split(",").every((x) => parseFloat(x) === 0), d).toBe(true);
});
