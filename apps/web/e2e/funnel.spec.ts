import { expect, test } from "@playwright/test";
import { registerNew, signInAdmin } from "./auth";

/** #284: a tagged link -> signup is visible to the admin under that source. */
test("a visit from a UTM link and its signup reach the admin funnel", async ({ browser }, info) => {
  const source = `e2e${Date.now()}`;
  const visitor = await browser.newContext();
  // automated browsers are not counted; this one plays a person
  await visitor.addInitScript(() => Object.defineProperty(navigator, "webdriver", { get: () => false }));
  const page = await visitor.newPage();
  const counted = page.waitForResponse((r) => r.url().endsWith("/v1/visits") && r.request().method() === "POST");
  await page.goto(`/?utm_source=${source}&utm_content=hr`);
  expect((await counted).status()).toBe(204);
  // the funnel leaves out our own test accounts (#467), so this visitor uses an outside domain
  await registerNew(page, "visitor", "", "example.kz");
  await visitor.close();

  const admin = await browser.newContext();
  const a = await admin.newPage();
  await signInAdmin(a);
  await a.goto("/admin");
  await a.getByTestId("admin-tab-funnel").click();
  const row = a.getByTestId(`funnel-${source}`);
  await expect(row).toContainText("1 (100%)");
  await expect(row).toContainText("рано");
  await a.screenshot({ path: info.outputPath("funnel.png"), fullPage: true });
  await admin.close();
});
