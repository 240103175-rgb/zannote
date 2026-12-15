import { expect, test } from "@playwright/test";
import { registerNew } from "./auth";
import { LABOR_CODE } from "./fixtures";

/** The user always sees what is happening: steps in an empty notebook, the question in the thread while it is answered. */
test("empty notebook guides, the asked question shows progress, a failed one comes back", async ({ page }) => {
  await registerNew(page, "e2e-fb");
  await page.waitForLoadState("networkidle");
  await page.getByTestId("nb-title").fill("Обратная связь");
  await page.getByTestId("nb-create").click();
  await expect(page).toHaveURL(/\/app\/n\//);
  await page.waitForLoadState("networkidle");

  // an empty notebook explains itself and the question box says why it is locked
  const guide = page.getByTestId("getting-started");
  await expect(guide).toContainText("С чего начать");
  await expect(page.getByTestId("question")).toBeDisabled();
  await expect(page.getByTestId("question")).toHaveAttribute("placeholder", /добавьте документ/);

  // popular codes fill the adilet link in one tap (the "Ссылка" tab; the library tab is the default)
  await page.getByRole("tab", { name: "Ссылка" }).click();
  await page.getByTestId("law-preset").filter({ hasText: "Трудовой кодекс" }).click();
  await expect(page.getByTestId("src-url")).toHaveValue("https://adilet.zan.kz/rus/docs/K1500000414");
  await expect(page.getByTestId("law-preset").filter({ hasText: "Трудовой кодекс" })).toHaveAttribute("aria-pressed", "true");

  await page.getByRole("tab", { name: "Текст" }).click();
  await page.getByTestId("src-title").fill("Трудовой кодекс РК");
  await page.getByTestId("src-text").fill(LABOR_CODE);
  await page.getByTestId("src-add").click();
  await expect(page.getByTestId("source")).toHaveAttribute("data-status", "ready", { timeout: 15_000 });
  await expect(guide).toContainText("Всё готово");

  // an example question goes into the box, not straight to the model
  await page.getByTestId("example-q").first().click();
  await expect(page.getByTestId("question")).toHaveValue(/временной нетрудоспособности/);

  // slow answer: the question moves into the thread at once, with live steps
  let release: () => void = () => undefined;
  const gate = new Promise<void>((r) => { release = r; });
  await page.route("**/questions", async (route) => { await gate; await route.continue(); });
  await page.getByTestId("ask").click();
  const pending = page.getByTestId("answer-pending");
  await expect(pending).toContainText("временной нетрудоспособности");
  await expect(pending).toContainText("Ищем нужные статьи");
  await expect(page.getByTestId("question")).toHaveValue("");
  await expect(page.getByTestId("ask")).toHaveAttribute("aria-busy", "true");
  release();
  await expect(page.getByTestId("answer").last()).toHaveAttribute("data-status", "ok");
  await expect(pending).toHaveCount(0);
  await page.unroute("**/questions");

  // a failed request puts the question back and says why
  await page.route("**/questions", (route) => route.fulfill({ status: 503, json: { detail: "gemini_generate_unavailable" } }));
  await page.getByTestId("question").fill("Что если сервер не ответит?");
  await page.getByTestId("ask").click();
  await expect(page.getByRole("alert").filter({ hasText: "перегружена" })).toBeVisible();
  await expect(page.getByTestId("question")).toHaveValue("Что если сервер не ответит?");
  await expect(page.getByTestId("answer-pending")).toHaveCount(0);
});

test("sign-in with the API unreachable stops spinning and says why", async ({ page }) => {
  await page.goto("/login");
  await page.waitForLoadState("networkidle");
  await page.route("**/v1/auth/login", (route) => route.abort("connectionrefused"));
  await page.getByTestId("auth-email").fill("nobody@zannote.kz");
  await page.getByTestId("auth-password").fill("E2e-password-1");
  await page.getByTestId("auth-submit").click();
  await expect(page.getByRole("alert").filter({ hasText: "Нет связи с сервером" })).toBeVisible();
  await expect(page.getByTestId("auth-submit")).toBeEnabled();
});
