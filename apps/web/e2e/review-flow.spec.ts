import { expect, test, type Page } from "@playwright/test";
import { openStudio } from "./studioSetup";

/** #404 premium review: sticky bar, keyboard, persisted undo, sequential mode, completion. */

type Detail = { stats: { issues: number; issues_decided: number; issues_open: number; findings: number; unverified: number; by_decision: Record<string, number> }; findings: { id: string; decision: string; suggestion: string | null }[] };

async function server(page: Page): Promise<Detail> {
  const [, nb, rid] = /\/app\/n\/([^/]+)\/review\/([^/?]+)/.exec(page.url())!;
  return page.evaluate(async ([n, r]) => {
    const res = await fetch(`http://localhost:8000/v1/notebooks/${n}/reviews/${r}`, { credentials: "include" });
    return (await res.json()) as Detail;
  }, [nb!, rid!]);
}

const inspector = (page: Page) => page.getByTestId("studio-inspector");

test("the review bar stays in reach, keys work, undo survives a reload", async ({ page }, info) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await openStudio(page);
  const first = await server(page);
  const withFix = first.findings.find((f) => f.suggestion && f.decision === "open")!;
  await page.locator(`[data-testid="studio-item"][data-finding-id="${withFix.id}"]`).click();

  // the bar is on screen without scrolling the explanation, and does not hide it
  const bar = page.getByTestId("review-bar");
  await expect(bar).toBeVisible();
  await page.waitForTimeout(700);
  await page.screenshot({ path: info.outputPath("review-bar.png") });
  await expect(bar).toBeInViewport({ ratio: 1 }); // the whole bar, before any scrolling
  await expect(page.getByTestId("studio-accept")).toBeInViewport();
  await expect(page.getByTestId("bar-stats")).toContainText(`Решено ${first.stats.issues_decided} из ${first.stats.issues}`);
  await expect(page.getByTestId("bar-position")).toContainText(`из ${first.findings.length}`);

  // keyboard: "?" opens the reference, Esc closes it; J does nothing while typing
  await page.keyboard.press("?");
  await expect(page.getByTestId("shortcuts-dialog")).toBeVisible();
  await page.waitForTimeout(700);
  await page.screenshot({ path: info.outputPath("shortcuts.png") });
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("shortcuts-dialog")).toHaveCount(0);
  await page.getByTestId("studio-search").focus();
  await page.keyboard.press("j");
  await expect(inspector(page)).toHaveAttribute("data-finding-id", withFix.id);
  await page.getByTestId("studio-search").blur();

  // O opens the cited law in place, Esc closes it and returns to the finding
  await page.keyboard.press("o");
  await expect(page.getByTestId("studio-source").getByTestId("law-article")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("studio-source")).toHaveCount(0);

  // a plain "a" does nothing; Shift+A accepts; it is stored
  await page.keyboard.press("a");
  await expect(page.getByTestId("studio-status-line")).toHaveCount(0);
  await page.keyboard.press("Shift+A");
  await expect(page.getByTestId("studio-status-line")).toHaveAttribute("data-decision", "accepted");
  await expect(page.getByTestId("bar-stats")).toContainText(`Решено ${first.stats.issues_decided + 1} из`);

  // reload: the decision is still there; U undoes it on the server
  await page.reload();
  await page.locator(`[data-testid="studio-item"][data-finding-id="${withFix.id}"]`).click();
  await expect(page.getByTestId("studio-status-line")).toHaveAttribute("data-decision", "accepted");
  await page.keyboard.press("u");
  await expect(page.getByTestId("studio-status-line")).toHaveCount(0);
  await page.reload();
  expect((await server(page)).findings.find((f) => f.id === withFix.id)!.decision).toBe("open");

  // the history keeps the decision and its undo
  await page.getByTestId("studio-tab-activity").click();
  await expect(page.locator('[data-testid="event"][data-action="undo"]')).toHaveCount(1);
  await expect(page.locator('[data-testid="event"][data-action="decision"]')).toHaveCount(1);
});

test("sequential review moves on, and a finished review shows the server's numbers", async ({ page }, info) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await openStudio(page);
  const start = await server(page);
  await page.getByTestId("studio-item").first().click();
  await page.getByTestId("bar-auto").check();

  // each "Later" decision opens the next undecided finding by itself
  for (let i = 0; i < start.findings.length; i++) {
    const s = await server(page);
    if (s.stats.issues_open === 0) break;
    const before = await inspector(page).getAttribute("data-finding-id");
    const open = s.findings.find((f) => f.id === before)?.decision === "open";
    if (!open) { await page.getByTestId("bar-next").click(); continue; }
    await page.getByTestId("studio-defer").click();
    if (s.stats.issues_open > 1) await expect(inspector(page)).not.toHaveAttribute("data-finding-id", before!);
  }

  const done = await server(page);
  expect(done.stats.issues_open).toBe(0);
  const box = page.getByTestId("review-complete");
  await expect(box).toBeVisible();
  await expect(box).toContainText("не значит, что договор юридически безопасен");
  await expect(page.getByTestId("cx-findings")).toHaveText(String(done.stats.findings));
  await expect(page.getByTestId("cx-deferred")).toHaveText(String(done.stats.by_decision.deferred));
  await expect(page.getByTestId("cx-open")).toHaveText("0");
  await expect(page.getByTestId("cx-unverified")).toHaveText(String(done.stats.unverified));
  await page.waitForTimeout(700);
  await page.screenshot({ path: info.outputPath("review-complete.png") });

  // still there after a reload (server state), and it can be put away to keep reviewing
  await page.reload();
  await expect(page.getByTestId("review-complete")).toBeVisible();
  await page.getByTestId("cx-reopen").click();
  await expect(page.getByTestId("review-complete")).toHaveCount(0);
  await expect(inspector(page)).toBeVisible();
});

test("the bar fits a phone and the reference lists the keys", async ({ page }, info) => {
  await openStudio(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByTestId("studio-pane-list").click();
  await page.getByTestId("studio-item").first().click();
  await expect(page.getByTestId("review-bar")).toBeInViewport();
  const box = (await page.getByTestId("review-bar").boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(391);
  await page.getByTestId("bar-more").locator("summary").click();
  await page.getByTestId("bar-shortcuts").click();
  await expect(page.getByTestId("shortcuts-dialog")).toContainText("Shift + A");
  await page.waitForTimeout(700);
  await page.screenshot({ path: info.outputPath("review-bar-phone.png") });
});
