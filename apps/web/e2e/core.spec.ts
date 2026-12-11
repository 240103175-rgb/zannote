import { expect, test } from "@playwright/test";
import { LABOR_CODE } from "./fixtures";

/** The single most important workflow (PRD §3): source -> question -> cited answer -> open source. */
test("ask a question and open the cited article", async ({ page }, info) => {
  await page.goto("/login");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Тестовый вход (только dev)").fill(`e2e-${Date.now()}@zannote.kz`);
  await page.getByTestId("dev-login").click();
  await expect(page).toHaveURL(/\/app$/);
  await page.waitForLoadState("networkidle"); // wait for hydration before submitting forms

  await page.getByTestId("nb-title").fill("Трудовые споры");
  await page.getByTestId("nb-create").click();
  await expect(page).toHaveURL(/\/app\/n\//);
  await page.waitForLoadState("networkidle");

  await page.getByRole("tab", { name: "Текст" }).click();
  await page.getByTestId("src-title").fill("Трудовой кодекс РК");
  await page.getByTestId("src-text").fill(LABOR_CODE);
  await page.getByTestId("src-add").click();
  await expect(page.getByTestId("source")).toHaveAttribute("data-status", "ready", { timeout: 15_000 });

  await page.getByTestId("question").fill("Можно ли расторгнуть трудовой договор в период временной нетрудоспособности?");
  await page.getByTestId("ask").click();

  const answer = page.getByTestId("answer").last();
  await expect(answer).toHaveAttribute("data-status", "ok");
  await expect(answer.getByTestId("cite").first()).toContainText("Статья 54");

  const viewer = page.getByTestId("viewer");
  await expect(viewer.locator("mark.cited")).toContainText("временной нетрудоспособности");
  await page.screenshot({ path: info.outputPath("cited-answer.png"), fullPage: true });
});

test("question outside the sources is refused, not invented", async ({ page }) => {
  await page.goto("/login");
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Тестовый вход (только dev)").fill(`e2e-r-${Date.now()}@zannote.kz`);
  await page.getByTestId("dev-login").click();
  await expect(page).toHaveURL(/\/app$/);
  await page.waitForLoadState("networkidle");
  await page.getByTestId("nb-title").fill("Пустой вопрос");
  await page.getByTestId("nb-create").click();
  await expect(page).toHaveURL(/\/app\/n\//);
  await page.waitForLoadState("networkidle");
  await page.getByRole("tab", { name: "Текст" }).click();
  await page.getByTestId("src-title").fill("ТК");
  await page.getByTestId("src-text").fill(LABOR_CODE);
  await page.getByTestId("src-add").click();
  await expect(page.getByTestId("source")).toHaveAttribute("data-status", "ready", { timeout: 15_000 });
  await page.getByTestId("question").fill("Какая погода в Токио завтра?");
  await page.getByTestId("ask").click();
  await expect(page.getByTestId("answer").last()).toHaveAttribute("data-status", "insufficient_context");
});
