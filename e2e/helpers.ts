import { readFileSync } from "node:fs";
import { expect, type Page } from "@playwright/test";

export const creds = () => JSON.parse(readFileSync("e2e/.auth.json", "utf8")) as { email: string; password: string; orgId: string };

export async function login(page: Page) {
  const c = creds();
  await page.goto("/login");
  await page.getByLabel("Email").fill(c.email);
  await page.getByLabel("Password").fill(c.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Command Centre" })).toBeVisible({ timeout: 30_000 });
}
