import { expect, test } from "@playwright/test";
import { login } from "./helpers";

test("tablet layout uses a collapsible navigation", async ({ page }) => {
  await login(page);
  const nav = page.getByRole("button", { name: "Open navigation" });
  await expect(nav).toBeVisible();
  await nav.click();
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Opportunity Matrix" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Easy vs Money Matrix" })).toBeVisible();
});
