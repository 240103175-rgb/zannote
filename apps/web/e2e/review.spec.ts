import { expect, test } from "@playwright/test";
import { registerNew } from "./auth";
import { CONTRACT, LABOR_LIMITS } from "./fixtures";

/** Differentiator vs a legal chatbot: check *your* contract clause by clause against the law. */
test("contract review opens the studio, cites the article in place and keeps one set of counters", async ({ page }, info) => {
  await registerNew(page, "e2e-rev");
  await page.waitForLoadState("networkidle");

  await page.getByTestId("nb-title").fill("Проверка договора");
  await page.getByTestId("nb-create").click();
  await expect(page).toHaveURL(/\/app\/n\//);
  await page.waitForLoadState("networkidle");

  for (const [title, text] of [["Трудовой кодекс РК", LABOR_LIMITS], ["Трудовой договор № 17", CONTRACT]]) {
    await page.getByRole("tab", { name: "Текст" }).click();
    await page.getByTestId("src-title").fill(title!);
    await page.getByTestId("src-text").fill(text!);
    await page.getByTestId("src-add").click();
    await expect(page.locator('[data-testid="source"][data-status="ready"]', { hasText: title! })).toBeVisible({ timeout: 15_000 });
  }

  await page.getByTestId("mode-review").click();
  await expect(page).toHaveURL(/tab=review/);
  await page.getByTestId("review-source").selectOption({ label: "Трудовой договор № 17" });
  await page.getByTestId("review-start").click();

  // #364: one review screen — a finished review opens the studio by itself
  await expect(page).toHaveURL(/\/review\//, { timeout: 25_000 });
  await expect(page.getByTestId("studio")).toHaveAttribute("data-status", "done");
  await expect(page.getByTestId("garland")).toHaveCount(0);

  // the counters are the server's stats: tiles, «decided» line and the legend agree
  const issues = Number(await page.getByTestId("ov-issues").locator("span").first().textContent());
  expect(issues).toBeGreaterThanOrEqual(2);
  await expect(page.getByTestId("ov-conflict").locator("span").first()).toHaveText("2");
  await expect(page.getByTestId("studio-decided")).toHaveText(`Решено 0 из ${issues}`);
  await expect(page.getByTestId("studio-legend")).toContainText("Пунктов в договоре:");

  // the cited provision opens in place: the whole article, the cited paragraph marked
  const hours = page.getByTestId("studio-item").filter({ hasText: "48 часов" });
  await hours.click();
  await page.getByTestId("studio-cite").first().click();
  const law = page.getByTestId("studio-source");
  await expect(law.getByTestId("law-article")).toContainText("Статья 68");
  await expect(law.getByTestId("law-cited")).toContainText("40 часов в неделю");
  await expect(law.getByTestId("law-cited")).toBeInViewport();
  await expect(law.getByTestId("law-provenance")).toContainText("не даты вступления закона в силу");
  await page.screenshot({ path: info.outputPath("studio-law.png"), fullPage: true });
  await law.getByTestId("law-toggle").click();
  await expect(law.getByTestId("law-article")).toHaveCount(0);
  await law.getByTestId("law-close").click();
  await expect(page.getByTestId("studio-source")).toHaveCount(0);

  // a decision moves every counter at once and survives a reload
  await expect(page.getByTestId("studio-accept")).toHaveAttribute("title", /итоговый текст/);
  await page.getByTestId("studio-accept").click();
  await expect(page.getByTestId("studio-decided")).toHaveText(`Решено 1 из ${issues}`);
  await page.reload();
  await expect(page.getByTestId("studio-decided")).toHaveText(`Решено 1 из ${issues}`);
  await expect(page.getByTestId("studio-status-line")).toBeVisible();

  // back to the notebook: the review card shows the same numbers and opens the studio again
  await page.getByTestId("studio-crumbs").getByRole("link", { name: "Проверка договора" }).click();
  await expect(page).toHaveURL(/tab=review/);
  const card = page.getByTestId("review-card").first();
  await expect(card.getByTestId("review-summary")).toContainText(`решено 1 из ${issues}`);
  await expect(page.getByTestId("finding")).toHaveCount(0);
  await card.getByTestId("open-studio").click();
  await expect(page).toHaveURL(/\/review\//);
  await page.getByTestId("studio-item").filter({ hasText: "48 часов" }).click();
  await page.getByTestId("bar-more").locator("summary").click(); // #404: rarer actions live in the bar menu
  await page.getByTestId("studio-reopen").click();
  await expect(page.getByTestId("studio-decided")).toHaveText(`Решено 0 из ${issues}`);
});

/** #242: a new user with only a contract gets the core laws in one click, no link hunting. */
test("contract review adds the library laws in one click and keeps the contract as the target", async ({ page }, info) => {
  await registerNew(page, "e2e-rev-lib");
  await page.waitForLoadState("networkidle");

  await page.getByTestId("nb-title").fill("Договор без законов");
  await page.getByTestId("nb-create").click();
  await expect(page).toHaveURL(/\/app\/n\//);
  await page.waitForLoadState("networkidle");

  await page.getByRole("tab", { name: "Текст" }).click();
  await page.getByTestId("src-title").fill("Трудовой договор № 17");
  await page.getByTestId("src-text").fill(CONTRACT);
  await page.getByTestId("src-add").click();
  await expect(page.locator('[data-testid="source"][data-status="ready"]', { hasText: "Трудовой договор" })).toBeVisible({ timeout: 15_000 });

  await page.getByTestId("mode-review").click();
  await expect(page).toHaveURL(/tab=review/);
  const need = page.getByTestId("review-need-laws");
  await expect(need).toBeVisible();
  await expect(page.getByTestId("review-add-library").or(page.getByTestId("review-library-preparing"))).toBeVisible({ timeout: 15_000 });

  if (await page.getByTestId("review-add-library").isVisible()) {
    await page.getByTestId("review-add-library").click();
    // whichever library laws are ready on this stack are added next to the contract
    await expect(page.locator('[data-testid="source"][data-status="ready"]').nth(1)).toBeVisible({ timeout: 15_000 });
    // the contract stays the default target, even though a library law was added after it
    await expect(page.getByTestId("review-source").locator("option:checked")).toHaveText("Трудовой договор № 17");
    await expect(page.getByTestId("review-start")).toBeEnabled();
  } else {
    // the library is still being prepared on this stack: the page says so instead of failing
    await expect(page.getByTestId("review-library-preparing")).toContainText("ещё готовятся");
  }
  await page.screenshot({ path: info.outputPath("review-library-start.png"), fullPage: true });
});
