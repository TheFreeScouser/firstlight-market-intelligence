import { expect, test } from "@playwright/test";
import { creds, login } from "./helpers";

test("unauthenticated users are redirected to an invite-only login", async ({ page }) => {
  await page.goto("/opportunities");
  await expect(page).toHaveURL(/\/login\?next=%2Fopportunities/);
  await expect(page.getByText("Accounts are created by an administrator")).toBeVisible();
  await expect(page.getByRole("link", { name: /sign up|register/i })).toHaveCount(0);
});

test("wrong password is rejected", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Email").fill(creds().email);
  await page.getByLabel("Password").fill("definitely-wrong-password");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByText("Sign-in failed")).toBeVisible();
});

test("API exports require a session", async ({ request }) => {
  expect((await request.get("/api/export/opportunities")).status()).toBe(401);
  expect((await request.get("/api/worker/tick")).status()).toBe(401);
});

test("sign in and navigate all twelve sections", async ({ page }) => {
  await login(page);
  const sections = [
    ["Market Explorer", "Market Explorer"], ["Demand Intelligence", "Demand Intelligence"], ["Competitor Intelligence", "Competitor Intelligence"],
    ["Opportunity Discovery", "Opportunity Discovery"], ["Opportunity Matrix", "Easy vs Money Matrix"], ["Product Studio", "Product Studio"],
    ["Customer Validation", "Customer Validation"], ["Financial Modelling", "Financial Modelling"], ["Watchlists & Alerts", "Watchlists & Alerts"],
    ["Research Reports", "Research Reports"], ["Settings", "Settings"], ["Command Centre", "Command Centre"],
  ];
  for (const [link, heading] of sections) {
    await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: link }).click();
    await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
  }
});
