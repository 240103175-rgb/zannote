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

  for (const sel of ['[data-testid="nb-create"]', '[data-testid="nb-delete"]', '[data-testid="user-menu"]', "header"]) {
    expect(await page.locator(sel).first().evaluate(userSelect), sel).toBe("none");
  }
  const row = page.getByRole("link", { name: /Блокнот для выделения/ });
  expect(await row.evaluate(userSelect)).toBe("none");

  // a drag across the list selects none of it
  const box = (await page.getByTestId("nb-delete").boundingBox())!;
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
