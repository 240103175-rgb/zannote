import fs from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { openStudio } from "./studioSetup";

const shot = (name: string) => (process.env.SHOTS ? { path: `${process.env.SHOTS}/${name}.png`, animations: "disabled" as const } : null);

/** Studio 2 (#354): viewer tools, bookmarks, selection comments, comparison, print, dashboard, analytics. */
test("studio 2: views, zoom, search, bookmark, selection comment, rename, star, xlsx, print, compare", async ({ page, context }) => {
  test.setTimeout(90_000); // one long journey: setup, ten features, a second page
  await page.setViewportSize({ width: 1440, height: 960 });
  await openStudio(page);

  // overview explains the overall level and shows the heatmap
  await expect(page.getByTestId("studio-overall")).toBeVisible();
  await expect(page.getByTestId("studio-facts")).toContainText("Республика Казахстан");
  await expect(page.getByTestId("heat-cell").first()).toBeVisible();

  // search inside the document highlights hits and counts them
  await page.getByTestId("doc-search").fill("работ");
  await expect(page.getByTestId("doc-hits")).toContainText(/1 из \d+/);
  await page.getByTestId("doc-hit-next").click();
  await expect(page.getByTestId("doc-hits")).toContainText(/2 из \d+/);
  await page.getByTestId("doc-search").fill("");

  // zoom
  const zoom = page.getByTestId("doc-zoom");
  const before = await zoom.textContent();
  await page.getByTestId("doc-zoom-in").click();
  await expect(zoom).not.toHaveText(before ?? "");

  // selecting a finding marks its quote in the text; bookmarks filter
  const [, nb, rid] = /\/app\/n\/([^/]+)\/review\/([^/?]+)/.exec(page.url())!;
  const detail = await page.evaluate(async ([n, r]) => {
    const res = await fetch(`http://localhost:8000/v1/notebooks/${n}/reviews/${r}`, { credentials: "include" });
    return (await res.json()) as { findings: { id: string; quote: string | null }[] };
  }, [nb!, rid!]);
  const quoted = detail.findings.find((f) => f.quote);
  if (quoted) {
    await page.locator(`[data-testid="studio-item"][data-finding-id="${quoted.id}"]`).click();
    await expect(page.getByTestId("studio-quote-mark")).toHaveText(quoted.quote!);
  }
  await page.locator('[data-testid="studio-item"]', { hasText: "п. 2.1" }).click();
  await page.getByTestId("studio-bookmark").click();
  await page.getByTestId("studio-kind").selectOption("bookmarked");
  await expect(page.getByTestId("studio-item")).toHaveCount(1);
  await page.reload();
  await expect(page.getByTestId("studio")).toHaveAttribute("data-status", "done");
  await page.getByTestId("studio-kind").selectOption("bookmarked");
  await expect(page.getByTestId("studio-item")).toHaveCount(1);
  await page.getByTestId("studio-kind").selectOption("all");

  // a comment on selected text
  await page.evaluate(() => {
    const pre = document.querySelector("[data-doc-text]")!;
    const walker = document.createTreeWalker(pre, NodeFilter.SHOW_TEXT);
    let node = walker.nextNode();
    while (node && !node.textContent!.includes("бухгалтера")) node = walker.nextNode();
    const at = node!.textContent!.indexOf("бухгалтера");
    const range = document.createRange();
    range.setStart(node!, at);
    range.setEnd(node!, at + "бухгалтера".length);
    const sel = window.getSelection()!;
    sel.removeAllRanges();
    sel.addRange(range);
    pre.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
  });
  await page.getByTestId("sel-comment").click();
  await page.getByTestId("sel-comment-text").fill("Уточнить должность");
  await page.getByTestId("sel-comment-save").click();
  await page.getByTestId("studio-tab-comments").click();
  await expect(page.getByTestId("comment").first()).toContainText("бухгалтера");
  { const o = shot("studio-selection-comment"); if (o) await page.screenshot(o); }

  // views: side-by-side, findings only, original (text source → explained, not faked)
  await page.getByTestId("studio-view-side").click();
  await expect(page.getByTestId("studio-side")).toBeVisible();
  { const o = shot("studio-side"); if (o) await page.screenshot(o); }
  await page.getByTestId("studio-view-findings").click();
  await expect(page.getByTestId("studio-findings-only")).toBeVisible();
  { const o = shot("studio-findings-only"); if (o) await page.screenshot(o); }
  await page.getByTestId("studio-view-original").click();
  await expect(page.getByTestId("studio-original-none")).toBeVisible();
  await page.getByTestId("studio-view-doc").click();

  // rename + star persist
  await page.getByTestId("studio-rename").click();
  await page.getByTestId("studio-rename-input").fill("Договор бухгалтера");
  await page.getByTestId("studio-rename-save").click();
  await expect(page.getByTestId("studio-title")).toHaveText("Договор бухгалтера");
  await page.getByTestId("studio-star").click();
  await expect(page.getByTestId("studio-star")).toHaveAttribute("aria-pressed", "true");

  // edit a clause so the draft differs from the original, then export XLSX
  const inspector = page.getByTestId("studio-inspector");
  await page.locator('[data-testid="studio-item"]', { hasText: "п. 2.1" }).click();
  await inspector.getByTestId("studio-edit").click();
  await page.getByTestId("studio-edit-text").fill("2.1. Режим работы: с 09:00 до 18:00, перерыв 1 час, пятидневная рабочая неделя.");
  await page.getByTestId("studio-edit-save").click();
  await expect(page.getByTestId("studio-save-state")).toContainText("Все изменения сохранены");
  await page.waitForLoadState("networkidle");
  // the menu closes when the page scrolls under it (the inspector may still be scrolling after the edit)
  const downloading = page.waitForEvent("download");
  await expect(async () => {
    if (!(await page.getByTestId("export-xlsx").isVisible())) await page.getByTestId("studio-export").click();
    await page.getByTestId("export-xlsx").click({ timeout: 2_000 });
  }).toPass({ timeout: 20_000 });
  const xlsx = await downloading;
  expect(xlsx.suggestedFilename()).toMatch(/\.xlsx$/);

  // printable clean draft: no comments, no analysis
  const studioUrl = page.url();
  const print = await context.newPage();
  await print.goto(`${new URL(studioUrl).pathname}/print?doc=draft`);
  await expect(print.getByTestId("print-draft")).toContainText("с 09:00 до 18:00");
  await expect(print.getByTestId("print-page")).not.toContainText("Уточнить должность");
  { const o = shot("print-draft"); if (o) await print.screenshot(o); }
  await print.close();

  // comparison: original vs current draft finds the changed clause and the changed time
  await page.getByTestId("studio-compare").click();
  await expect(page).toHaveURL(/\/compare\?/);
  await expect(page.getByTestId("cmp-summary")).toContainText("Изменено: 1");
  await page.getByTestId("cmp-next").click();
  await expect(page.locator('[data-testid="cmp-row"][data-status="changed"]')).toContainText("18:00");
  { const o = shot("compare"); if (o) await page.screenshot(o); }
  const [cmp] = await Promise.all([page.waitForEvent("download"), page.getByTestId("cmp-export").click()]);
  expect(cmp.suggestedFilename()).toMatch(/\.docx$/);
});

test("contracts dashboard: favourites, archive, trash, restore, analytics", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 960 });
  await openStudio(page);
  await page.goto("/app/contracts");
  const row = page.getByTestId("contract-row");
  await expect(row).toHaveCount(1);

  await page.getByTestId("contracts-search").fill("нет такого");
  await expect(page.getByTestId("contracts-empty")).toBeVisible();
  await page.getByTestId("contracts-search").fill("договор № 5");
  await expect(row).toHaveCount(1);
  await page.getByTestId("contracts-search").fill("");
  await page.waitForLoadState("networkidle");

  await row.getByTestId("row-menu").click();
  await page.getByTestId("row-star").click();
  await page.getByTestId("view-favorites").click();
  await expect(row).toHaveCount(1);
  { const o = shot("contracts-dashboard"); if (o) await page.screenshot(o); }

  await page.getByTestId("view-active").click();
  await row.getByTestId("row-menu").click();
  await page.getByTestId("row-archive").click();
  await expect(page.getByTestId("contracts-empty")).toBeVisible();
  await page.getByTestId("view-archived").click();
  await expect(row).toHaveCount(1);

  await row.getByTestId("row-menu").click();
  await page.getByTestId("row-delete").click();
  await expect(page.getByTestId("contracts-empty")).toBeVisible();
  await page.getByTestId("view-trash").click();
  await expect(row).toHaveCount(1);
  await row.getByTestId("row-menu").click();
  await page.getByTestId("row-restore").click();
  await expect(page.getByTestId("contracts-empty")).toBeVisible();

  // analytics come from the stored review
  await expect(page.getByTestId("an-Total")).toContainText("1");
  await expect(page.getByTestId("an-severity")).toBeVisible();
  { const o = shot("contracts-analytics"); if (o) await page.screenshot(o); }
  await page.getByTestId("an-range").selectOption("7");
  await expect(page.getByTestId("an-Total")).toContainText("1");
});

test("studio on a tablet: analysis opens as a drawer", async ({ page }) => {
  await openStudio(page);
  await page.setViewportSize({ width: 1024, height: 900 });
  await page.reload();
  await expect(page.getByTestId("studio")).toHaveAttribute("data-status", "done");
  await expect(page.getByTestId("studio-list")).toBeVisible();
  await page.locator('[data-testid="studio-item"]', { hasText: "п. 2.1" }).click();
  await expect(page.getByTestId("studio-inspector")).toBeVisible();
  await expect(page.getByTestId("studio-calcs")).toContainText("57");
  { const o = shot("studio-tablet-drawer"); if (o) await page.screenshot(o); }
  await page.locator("[data-drawer-close]").first().click();
  await expect(page.getByTestId("studio-inspector")).toBeHidden();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
});

test("readiness: server PDF, re-attach the original, DOCX preview, back keeps filters", async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1440, height: 960 });
  await openStudio(page);

  // PDF comes from the server as a file, no print dialog
  const pdf = page.waitForEvent("download");
  await expect(async () => {
    if (!(await page.getByTestId("export-pdf-draft").isVisible())) await page.getByTestId("studio-export").click();
    await page.getByTestId("export-pdf-draft").click({ timeout: 2_000 });
  }).toPass({ timeout: 20_000 });
  const file = await pdf;
  expect(file.suggestedFilename()).toMatch(/\.pdf$/);
  const head = fs.readFileSync(String(await file.path())).subarray(0, 4).toString();
  expect(head).toBe("%PDF");

  // the contract was pasted as text: attach the same text as a DOCX, the analysis stays
  await page.getByTestId("studio-view-original").click();
  await expect(page.getByTestId("studio-original-none")).toBeVisible();
  // the same text as the pasted contract, saved as Word (e2e/fixtures/contract5.docx)
  await page.getByTestId("reupload-input").setInputFiles(path.join(__dirname, "fixtures", "contract5.docx"));
  await expect(page.getByTestId("docx-preview")).toContainText("ТРУДОВОЙ ДОГОВОР", { timeout: 15_000 });
  await expect(page.getByTestId("docx-limits")).toBeVisible();
  await expect(page.getByTestId("studio-item").first()).toBeVisible();

  // breadcrumbs: back to the contracts list with its search kept
  await page.goto("/app/contracts?q=%D0%B4%D0%BE%D0%B3%D0%BE%D0%B2%D0%BE%D1%80");
  await expect(page.getByTestId("contracts-search")).toHaveValue("договор");
  await page.getByTestId("contract-row").getByRole("link").first().click();
  await expect(page.getByTestId("studio")).toHaveAttribute("data-status", "done");
  await page.getByTestId("studio-crumbs-back").click();
  await expect(page).toHaveURL(/\/app\/contracts\?q=/);
  await expect(page.getByTestId("contracts-search")).toHaveValue("договор");
});
