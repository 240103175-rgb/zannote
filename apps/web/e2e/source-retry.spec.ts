import { expect, test, type Page, type Route } from "@playwright/test";
import { registerNew } from "./auth";

/** #365: a document that failed to process can be retried, and a failed action is said out loud. */

async function notebookWithDocument(page: Page, prefix: string): Promise<void> {
  await registerNew(page, prefix);
  await page.getByTestId("nb-title").fill("Повтор обработки");
  await page.getByTestId("nb-create").click();
  await expect(page).toHaveURL(/\/app\/n\//);
  await page.waitForLoadState("networkidle");
  await page.getByTestId("tab-text").click();
  await page.getByTestId("src-title").fill("Договор поставки");
  await page.getByTestId("src-text").fill("Поставщик передаёт товар в течение десяти дней. Покупатель оплачивает товар в течение пяти дней.");
  await page.getByTestId("src-add").click();
  await expect(page.getByTestId("source").filter({ hasText: "Договор поставки" }))
    .toHaveAttribute("data-status", "ready", { timeout: 60_000 });
}

/** The real list, with every document shown as failed until `failing.on` is switched off. */
async function showAsFailed(page: Page, failing: { on: boolean }): Promise<void> {
  await page.route(/\/v1\/notebooks\/[^/]+\/sources(\?.*)?$/, async (route: Route) => {
    if (route.request().method() !== "GET" || !failing.on) return route.continue();
    const res = await route.fetch();
    const body = await res.json();
    for (const s of body.items) Object.assign(s, { status: "failed", error: "empty_document", chunk_count: 0 });
    await route.fulfill({ response: res, json: body });
  });
}

test("a failed document has «Повторить», which queues it again", async ({ page }) => {
  await notebookWithDocument(page, "e2e-retry");
  const failing = { on: true };
  await showAsFailed(page, failing);
  await page.reload();
  const doc = page.getByTestId("source").filter({ hasText: "Договор поставки" });
  await expect(doc).toHaveAttribute("data-status", "failed");

  const retry = doc.getByTestId("src-retry");
  await expect(retry).toBeVisible();
  await expect(retry).toHaveText("Повторить");
  // the same action sits in the «⋯» menu
  await doc.getByTestId("src-menu").click();
  await expect(page.getByTestId("src-retry-menu")).toBeVisible();
  await page.keyboard.press("Escape");

  const called = page.waitForRequest((r) => r.method() === "POST" && /\/sources\/[^/]+\/retry$/.test(r.url()));
  failing.on = false; // from now on the list shows what the server really has
  await retry.click();
  await called;
  await expect(doc).not.toHaveAttribute("data-status", "failed", { timeout: 30_000 });
  await expect(doc.getByTestId("src-retry")).toHaveCount(0);
});

test("a retry or a delete that fails is said out loud, not swallowed", async ({ page }) => {
  await notebookWithDocument(page, "e2e-retryerr");
  await showAsFailed(page, { on: true });
  await page.reload();
  const doc = page.getByTestId("source").filter({ hasText: "Договор поставки" });

  await page.route(/\/sources\/[^/]+\/retry$/, (route) => route.fulfill({ status: 503, json: { detail: "unavailable" } }));
  await doc.getByTestId("src-retry").click();
  await expect(page.getByTestId("toast").filter({ hasText: "Не удалось повторить обработку" })).toBeVisible();
  await expect(doc.getByTestId("src-retry")).toBeEnabled();

  await page.route(/\/sources\/[^/]+$/, (route) =>
    route.request().method() === "DELETE" ? route.fulfill({ status: 503, json: { detail: "unavailable" } }) : route.continue());
  await doc.getByTestId("src-menu").click();
  await page.getByTestId("src-delete").click();
  await page.getByTestId("src-delete-yes").click();
  await expect(page.getByTestId("toast").filter({ hasText: "Не удалось удалить документ" })).toBeVisible();
  await expect(doc).toHaveCount(1);
});
