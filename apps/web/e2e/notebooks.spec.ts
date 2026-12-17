import { expect, test } from "@playwright/test";
import { registerNew } from "./auth";

/** #317: deleting a notebook really deletes it — the list, the counters, and after a reload. */
test("create and delete a notebook; the deletion survives a reload", async ({ page }) => {
  await registerNew(page, "e2e-nb");
  await page.getByTestId("nb-title").fill("Удалить меня");
  await page.getByTestId("nb-create").click();
  await expect(page).toHaveURL(/\/app\/n\//);
  await page.goto("/app");
  await page.waitForLoadState("networkidle");
  await expect(page.getByTestId("nb-menu")).toHaveCount(1);

  await page.getByTestId("nb-menu").click();
  await page.getByTestId("nb-delete").click();
  await expect(page.getByRole("dialog")).toContainText("Удалить меня");
  const del = page.waitForResponse((r) => r.request().method() === "DELETE" && /\/v1\/notebooks\//.test(r.url()));
  await page.getByTestId("remove-confirm").click();
  expect((await del).status()).toBe(204);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByTestId("nb-menu")).toHaveCount(0);
  await expect(page.locator("p.error[role=alert]")).toHaveCount(0);

  await page.reload();
  await page.waitForLoadState("networkidle");
  await expect(page.getByTestId("nb-menu")).toHaveCount(0);
});

/** #317: a deleted notebook is one click from coming back — the undo toast, then the trash. */
test("undo a delete from the toast, then restore from the trash", async ({ page }) => {
  await registerNew(page, "e2e-trash");
  await page.getByTestId("nb-title").fill("Корзина");
  await page.getByTestId("nb-create").click();
  await expect(page).toHaveURL(/\/app\/n\//);

  // deleted from inside the notebook: the list page it lands on offers «Отменить»
  await page.getByTestId("ws-menu").click();
  await page.getByTestId("ws-delete").click();
  await page.getByTestId("remove-confirm").click();
  await expect(page).toHaveURL(/\/app$/);
  await expect(page.getByTestId("nb-menu")).toHaveCount(0);
  await page.getByTestId("toast-action").click();
  await expect(page.getByTestId("nb-menu")).toHaveCount(1);

  // deleted from the list, no undo: it waits in the trash and comes back from there
  await page.getByTestId("nb-menu").click();
  await page.getByTestId("nb-delete").click();
  await page.getByTestId("remove-confirm").click();
  await expect(page.getByTestId("nb-menu")).toHaveCount(0);
  await page.getByTestId("trash").locator("summary").click();
  await expect(page.getByTestId("trash")).toContainText("Корзина");
  await page.getByTestId("trash-restore").click();
  await expect(page.getByTestId("nb-menu")).toHaveCount(1);
  await page.reload();
  await page.waitForLoadState("networkidle");
  await expect(page.getByTestId("nb-menu")).toHaveCount(1);
  await expect(page.getByTestId("trash")).toHaveCount(0);
});
