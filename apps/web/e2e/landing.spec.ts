import { expect, test } from "@playwright/test";

test("landing shows the contract-review demo and pricing with checkout intent", async ({ page }, info) => {
  await page.goto("/?utm_source=e2e");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Проверьте договор по законодательству РК");
  await expect(page.getByTestId("stamp")).toHaveAttribute("aria-label", /2 замечания/);
  await expect(page.locator("mark.cited").first()).toBeVisible();
  await expect(page.getByTestId("note-36")).toContainText("ст. 36");
  await expect(page.getByTestId("note-68")).toContainText("ст. 68");
  await expect(page.getByTestId("checkout-pro")).toBeVisible();
  await page.screenshot({ path: info.outputPath("landing.png"), fullPage: true });
});

test("the first Tab offers a skip link to the page content", async ({ page }) => {
  await page.goto("/pricing");
  await page.waitForLoadState("networkidle");
  await page.keyboard.press("Tab");
  const skip = page.getByRole("link", { name: "Перейти к содержанию" });
  await expect(skip).toBeFocused();
  await expect(skip).toBeInViewport();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/#main$/);
  await expect(page.locator("main#main")).toBeInViewport();
});

/** #301: the five hero panels open real parts of the product, and nothing is hidden without motion. */
test("hero panels open real features; reduced motion hides nothing", async ({ page }) => {
  await page.goto("/");
  const panels = page.locator('[data-testid^="hero-panel-"]');
  await expect(panels).toHaveCount(5);
  expect(await panels.evaluateAll((a) => a.map((x) => x.getAttribute("href")))).toEqual([
    "/library", "/#contract", "/#how", "/library/saved", "/app",
  ]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  await page.getByTestId("hero-panel-library").click();
  await expect(page).toHaveURL(/\/library$/);

  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveCSS("opacity", "1");
  await page.waitForTimeout(300);
  expect(await page.locator('[data-reveal="waiting"]').count()).toBe(0);
  await expect(page.locator("#contract")).toHaveCSS("opacity", "1");
});

/** #414: on a phone the long word of the title is not split across lines without a hyphen. */
test("phone title keeps every word whole", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto("/");
  const split = await page.locator("h1#hero-h").evaluate((h1) => {
    const node = [...h1.childNodes].find((n) => n.nodeType === Node.TEXT_NODE && /\S/.test(n.textContent ?? ""))!;
    const text = node.textContent ?? "";
    const broken: string[] = [];
    for (const m of text.matchAll(/\S+/g)) {
      const r = document.createRange();
      r.setStart(node, m.index!);
      r.setEnd(node, m.index! + m[0].length);
      const tops = new Set([...r.getClientRects()].map((c) => Math.round(c.top)));
      if (tops.size > 1) broken.push(m[0]);
    }
    return broken;
  });
  expect(split).toEqual([]);
});
