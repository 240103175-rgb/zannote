import { expect, test } from "@playwright/test";
import { registerNew } from "./auth";

/** The built-in law library is the default way to add a law: no link hunting on adilet. */
test("law library is offered first in an empty notebook", async ({ page }) => {
  await registerNew(page, "lib");
  await page.waitForLoadState("networkidle");
  await page.getByTestId("nb-title").fill("Библиотека");
  await page.getByTestId("nb-create").click();
  await expect(page).toHaveURL(/\/app\/n\//);
  await expect(page.getByRole("tab", { name: "Библиотека" })).toHaveAttribute("aria-selected", "true");
  const laws = page.getByTestId("library-law");
  await expect(laws.first()).toBeVisible();
  expect(await laws.count()).toBeGreaterThanOrEqual(5);
  await expect(page.getByTestId("library")).toContainText("Трудовой кодекс РК");
  // every law offers either an instant add or says it is still being prepared
  for (const law of await laws.all()) {
    await expect(law.getByTestId("library-add").or(law.getByText("Готовится…"))).toBeVisible();
  }
});
