import { expect, test, type Page } from "@playwright/test";
import { PASSWORD } from "./auth";
import { CONTRACT, LABOR_CODE, LABOR_LIMITS } from "./fixtures";
import { expectNoRussian, registerIn, texts, setLangCookie } from "./lang";
import { reviewHeadline } from "../src/lib/findings";

/**
 * #336: the main journeys in Kazakh and English. Expected texts come from the same
 * dictionaries as the app; on every screen `expectNoRussian` fails on any Russian interface
 * text. Laws, contracts and the AI's quotes are content and stay in the language they were
 * written in (marked `data-content`).
 */
const NAMES = {
  kk: { nb: "Еңбек даулары", law: "Еңбек кодексі", contract: "Еңбек шарты № 17", review: "Шартты тексеру" },
  en: { nb: "Labour disputes", law: "Labour Code", contract: "Employment contract 17", review: "Contract check" },
} as const;

async function addText(page: Page, title: string, body: string): Promise<void> {
  if (await page.getByTestId("src-open").isVisible()) await page.getByTestId("src-open").click();
  await page.getByTestId("tab-text").click();
  await page.getByTestId("src-title").fill(title);
  await page.getByTestId("src-text").fill(body);
  await page.getByTestId("src-add").click();
  await expect(page.locator('[data-testid="source"][data-status="ready"]', { hasText: title })).toBeVisible({ timeout: 15_000 });
}

for (const lang of ["kk", "en"] as const) {
  const { t, tn } = texts(lang);
  const n = NAMES[lang];

  test.describe(`interface in ${lang}`, () => {
    test(`${lang}: notebook, document, cited answer, menus, delete, undo, trash`, async ({ page }) => {
      await registerIn(page, lang, "e2e-j");
      await expect(page.locator("html")).toHaveAttribute("lang", lang);
      await expect(page.locator("h1")).toHaveText(t("dash.title"));
      await expectNoRussian(page, lang, "dashboard (empty)");

      await page.getByTestId("nb-title").fill(n.nb);
      await page.getByTestId("nb-create").click();
      await expect(page).toHaveURL(/\/app\/n\//);
      await expectNoRussian(page, lang, "empty notebook");

      await addText(page, n.law, LABOR_CODE);
      await expectNoRussian(page, lang, "notebook with a document");

      // the question is the user's own text; the extractive test model answers from the law
      await page.getByTestId("question").fill("Можно ли расторгнуть трудовой договор в период временной нетрудоспособности?");
      await page.getByTestId("ask").click();
      const answer = page.getByTestId("answer").last();
      await expect(answer).toHaveAttribute("data-status", "ok");
      await expect(answer.getByTestId("copy-answer")).toHaveText(t("ans.copy"));
      await answer.getByTestId("cite").first().click();
      await expect(page.getByTestId("viewer")).toBeVisible();
      await expectNoRussian(page, lang, "cited answer and source viewer");

      await page.getByTestId("ws-menu").click();
      await expect(page.getByRole("menuitem")).toHaveText([t("ws.rename"), t("more.copyLink"), t("ws.delete")]);
      await expectNoRussian(page, lang, "notebook «⋯» menu");
      await page.keyboard.press("Escape");

      await page.getByTestId("nb-share").click();
      await expect(page.getByRole("dialog")).toBeVisible();
      await expectNoRussian(page, lang, "share dialog");
      await page.keyboard.press("Escape");

      await page.getByTestId("ws-menu").click();
      await page.getByTestId("ws-delete").click();
      await expect(page.getByRole("dialog")).toBeVisible();
      await expectNoRussian(page, lang, "delete dialog");
      await page.getByTestId("remove-confirm").click();
      await expect(page).toHaveURL(/\/app$/);
      await expect(page.getByTestId("toast-action")).toBeVisible();
      await expectNoRussian(page, lang, "dashboard with the undo toast");
      await page.getByTestId("toast-action").click();
      await expect(page.getByTestId("nb-menu")).toHaveCount(1);

      await page.getByTestId("nb-menu").click();
      await expect(page.getByRole("menuitem")).toHaveText([t("more.open"), t("more.copyLink"), t("dash.rename"), t("dash.delete")]);
      await page.getByTestId("nb-delete").click();
      await page.getByTestId("remove-confirm").click();
      await expect(page.getByTestId("nb-menu")).toHaveCount(0);
      await page.getByTestId("trash").locator("summary").click();
      await expect(page.getByTestId("trash-restore")).toBeVisible();
      await expectNoRussian(page, lang, "dashboard trash");
      await page.getByTestId("trash-restore").click();
      await expect(page.getByTestId("nb-menu")).toHaveCount(1);
      await expectNoRussian(page, lang, "dashboard (one notebook)");
    });

    test(`${lang}: contract review with decisions`, async ({ page }) => {
      await registerIn(page, lang, "e2e-jr");
      await page.getByTestId("nb-title").fill(n.review);
      await page.getByTestId("nb-create").click();
      await expect(page).toHaveURL(/\/app\/n\//);
      await addText(page, n.law, LABOR_LIMITS);
      await addText(page, n.contract, CONTRACT);

      await page.getByTestId("src-menu").last().click();
      await page.getByTestId("src-review").click();
      await expect(page.getByTestId("mode-review")).toHaveText(t("ws.modeReview"));
      await expect(page.getByTestId("review-source").locator("option:checked")).toHaveText(new RegExp(n.contract));
      await expectNoRussian(page, lang, "review tab before a run");
      await page.getByTestId("review-start").click();
      await expect(page.getByTestId("review")).toHaveAttribute("data-status", "done", { timeout: 20_000 });
      await expect(page.getByTestId("review-headline")).toHaveText(reviewHeadline({ clause_total: 3, conflicts: 2, unchecked: 0 }, t, tn));
      await expectNoRussian(page, lang, "review report");

      const conflict = page.locator('[data-testid="finding"][data-verdict="conflict"]').first();
      await conflict.getByTestId("finding-accept").click();
      await expect(conflict).toHaveAttribute("data-decision", "accepted");
      await conflict.getByTestId("finding-note-edit").click();
      await expectNoRussian(page, lang, "finding note editor");
      await conflict.getByTestId("finding-note-input").fill(lang === "kk" ? "Қол қоймас бұрын сұрау" : "Ask before signing");
      await conflict.getByTestId("finding-note-save").click();
      await page.getByTestId("filter-status-accepted").click();
      await expect(page.getByTestId("finding")).toHaveCount(1);
      await expectNoRussian(page, lang, "review filtered by decision");

      // #348: the studio speaks the same language
      await page.getByTestId("open-studio").click();
      await expect(page.getByTestId("studio")).toHaveAttribute("data-status", "done");
      await expect(page.getByTestId("ov-issues")).toContainText(t("st.ovIssues"));
      await expectNoRussian(page, lang, "studio");
      await page.getByTestId("studio-item").first().click();
      await expect(page.getByTestId("studio-inspector")).toBeVisible();
      await expectNoRussian(page, lang, "studio inspector");
      await page.getByTestId("studio-tab-versions").click();
      await expect(page.getByTestId("version-item").first()).toBeVisible();
      await page.getByTestId("studio-tab-activity").click();
      await expect(page.getByTestId("event").first()).toBeVisible();
      await expectNoRussian(page, lang, "studio activity");
      await page.goto("/app/contracts");
      await expect(page.getByTestId("contract-row")).toHaveCount(1);
      await expectNoRussian(page, lang, "contracts list");
    });

    test(`${lang}: library, law page, account, pricing, sign out and in`, async ({ page }) => {
      const email = await registerIn(page, lang, "e2e-jl");
      await page.goto("/library");
      await expect(page.locator("h1")).toHaveText(t("lib.title"));
      await expectNoRussian(page, lang, "law library");
      const card = page.getByTestId("library-law").first();
      if (await card.count()) {
        await card.click();
        await expect(page.getByTestId("law-title")).toBeVisible();
        await expectNoRussian(page, lang, "law page");
      }

      await page.goto("/app/account");
      await expectNoRussian(page, lang, "account");
      await page.goto("/library/saved");
      await expectNoRussian(page, lang, "saved articles");
      await page.goto("/billing/checkout?plan=pro");
      await expectNoRussian(page, lang, "checkout");

      await page.goto("/app");
      await page.waitForLoadState("networkidle");
      await page.keyboard.press("Control+k");
      await expect(page.getByTestId("palette-item").first()).toBeVisible();
      await expectNoRussian(page, lang, "Ctrl+K search");
      await page.keyboard.press("Escape");
      await page.goto("/pricing");
      await expect(page.locator("h1")).toHaveText(t("pr.title"));
      await expectNoRussian(page, lang, "pricing");
      await page.goto("/app/does-not-exist");
      await expectNoRussian(page, lang, "404 page");

      await page.goto("/app");
      await page.getByTestId("user-menu").click();
      await expectNoRussian(page, lang, "account menu");
      await page.getByTestId("logout").click();
      await expect(page).toHaveURL(/\/$/);
      await expectNoRussian(page, lang, "landing");

      await page.goto("/login");
      await page.getByTestId("auth-email").fill(email);
      await page.getByTestId("auth-password").fill("wrong-password");
      await page.getByTestId("auth-submit").click();
      await expect(page.getByTestId("auth-error")).toBeVisible();
      await expectNoRussian(page, lang, "login with a wrong password");
      await page.getByTestId("auth-password").fill(PASSWORD);
      await page.getByTestId("auth-submit").click();
      await expect(page).toHaveURL(/\/app$/);
    });

    test(`${lang}: a guest opens an invite and joins`, async ({ page, browser }) => {
      await registerIn(page, lang, "e2e-ji");
      await page.getByTestId("nb-title").fill(n.nb);
      await page.getByTestId("nb-create").click();
      await expect(page).toHaveURL(/\/app\/n\//);
      const notebook = new URL(page.url()).pathname;
      await page.getByTestId("nb-share").click();
      await page.getByTestId("share-create").click();
      const link = page.getByTestId("share-link").first().getByRole("button").first();
      const token = /\/join\/([\w-]+)$/.exec((await link.getAttribute("title")) ?? "")?.[1];
      expect(token).toBeTruthy();
      await expectNoRussian(page, lang, "share dialog with a link");

      const guest = await (await browser.newContext()).newPage();
      await setLangCookie(guest, lang);
      await guest.goto(`/join/${token}`);
      await expect(guest).toHaveURL(/\/register\?next=/);
      await expect(guest.getByTestId("invite-note")).toBeVisible();
      await expectNoRussian(guest, lang, "register page from an invite");
      await guest.getByTestId("auth-name").fill("Guest");
      await guest.getByTestId("auth-email").fill(`e2e-guest-${lang}-${Date.now()}@zannote.kz`);
      await guest.getByTestId("auth-password").fill(PASSWORD);
      await guest.getByTestId("auth-password2").fill(PASSWORD);
      await guest.getByTestId("auth-submit").click();
      await expect(guest).toHaveURL(notebook);
      await expectNoRussian(guest, lang, "notebook as an editor");
      await guest.close();
    });
  });
}
