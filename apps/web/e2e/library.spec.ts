import { expect, test } from "@playwright/test";
import { registerNew } from "./auth";

/** The built-in law library is the default way to add a law: no link hunting on adilet. */
test("law library is offered first in an empty notebook", async ({ page }) => {
  await registerNew(page, "lib");
  await page.waitForLoadState("networkidle");
  await page.getByTestId("nb-title").fill("Библиотека");
  await page.getByTestId("nb-create").click();
  await expect(page).toHaveURL(/\/app\/n\//);
  const textTab = page.getByRole("tab", { name: "Текст" });
  await expect(page.getByTestId("library-add").first().or(textTab.and(page.locator('[aria-selected="true"]')))).toBeVisible();
  if ((await textTab.getAttribute("aria-selected")) === "true") {
    // nothing indexed yet: the text tab opens instead, and the library says why it is empty
    await expect(page.getByRole("tab", { name: "Текст" })).toHaveAttribute("aria-selected", "true");
    await page.getByRole("tab", { name: "Библиотека" }).click();
    await expect(page.getByTestId("library-preparing")).toBeVisible();
    return;
  }
  await expect(page.getByRole("tab", { name: "Библиотека" })).toHaveAttribute("aria-selected", "true");
  const laws = page.getByTestId("library-law");
  await expect(laws.first()).toBeVisible();
  // the seeded laws are always offered (ready or still being prepared); other e2e tests may add more
  expect(await laws.count()).toBeGreaterThanOrEqual(2);
  await expect(page.getByTestId("library")).toContainText("Трудовой кодекс РК");
  // every law offers either an instant add or says it is still being prepared
  for (const law of await laws.all()) {
    await expect(law.getByTestId("library-add").or(law.getByText("Готовится…"))).toBeVisible();
  }
});
