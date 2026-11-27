import { expect, test } from "@playwright/test";
import { login } from "./helpers";

/**
 * Brief §26 acceptance criteria, end to end:
 * login → research → evidence → demand → suppliers → gaps → opportunities →
 * scoring → evidence inspection → matrix → validation → blueprint →
 * financial model → report export.
 */
test("full research-to-report workflow", async ({ page }) => {
  await login(page); // 1

  // 2–3. Enter a UK customer problem and run an AI-assisted research job.
  await page.goto("/markets");
  await page.locator("textarea[name=objective]").fill("Find expensive recurring admin problems in UK accountancy practices with 5-30 staff");
  await page.locator("input[name=industry]").fill("Accountancy");
  await page.locator("input[name=problem]").fill("Chasing clients for documents before deadlines");
  await page.getByRole("button", { name: /Quick Scan/ }).click();
  await page.getByRole("button", { name: "Start research" }).click();
  await expect(page).toHaveURL(/\/jobs\//);
  await expect(page.getByText("Completed", { exact: true }).first()).toBeVisible({ timeout: 90_000 });

  // 4. Traceable evidence stored; agents logged with tokens and cost.
  await expect(page.getByText("Verified evidence", { exact: true })).toBeVisible();
  await expect(page.getByText(/rejected [1-9]\d* unverifiable/).first()).toBeVisible();
  for (const agent of ["Market Scout", "Evidence Extractor", "Demand Analyst", "Competition Analyst", "Opportunity Analyst", "Critical Review", "Executive Analyst"]) {
    await expect(page.getByRole("cell", { name: agent }).first()).toBeVisible();
  }

  // 5. Demand analysed.
  await page.goto("/demand");
  await expect(page.getByText("Rising administrative workload").first()).toBeVisible();
  // 6–7. Suppliers analysed and supply gap assessed.
  await page.goto("/competitors");
  await expect(page.getByText("Example Software Ltd").first()).toBeVisible();
  await expect(page.getByText(/Supplier register/)).toBeVisible();

  // 8–10. Specific opportunity, weighted score, evidence inspection.
  await page.goto("/opportunities");
  await page.getByRole("link", { name: /Automated document collection/ }).first().click();
  await expect(page.getByText("Market Opportunity Index")).toBeVisible();
  await expect(page.getByText("Quote verified").first()).toBeVisible();
  await expect(page.getByRole("cell", { name: "Unknown" }).first()).toBeVisible();
  await expect(page.getByText(/Insufficient evidence \(AI suggested 9\/10/)).toBeVisible();

  // Adjust a score (audited) — separate from the AI estimate.
  await page.getByRole("row", { name: /Repeatability/ }).getByRole("button", { name: "Adjust" }).click();
  await page.getByLabel(/Your score/).fill("9");
  await page.getByLabel(/Reason/).fill("Three practices use identical workflows");
  await page.getByRole("button", { name: "Save adjustment" }).click();
  await expect(page.getByText("Score saved")).toBeVisible();
  await expect(page.getByText("Your note: Three practices use identical workflows")).toBeVisible();

  // A high score cannot by itself mark the opportunity validated.
  await page.getByLabel("Validation stage").selectOption("validated");
  await page.getByRole("button", { name: "Move" }).click();
  await expect(page.getByText(/Validation gates are not all met/).first()).toBeVisible();
  // 12. Save for customer validation.
  await page.getByLabel("Validation stage").selectOption("shortlisted");
  await page.getByRole("button", { name: "Move" }).click();
  await expect(page.getByText("Stage updated")).toBeVisible();
  const oppUrl = page.url();

  // 11. Compare on the Easy vs Money matrix.
  await page.goto("/matrix");
  await expect(page.getByText("Easy, High Money (1)")).toBeVisible();
  await expect(page.getByText(/Matrix positions are AI or user estimates/)).toBeVisible();

  // Customer validation workspace: record an interview.
  await page.goto(oppUrl.replace("/opportunities/", "/validation/"));
  await expect(page.getByText("Customer interview guide")).toBeVisible();
  await page.getByRole("button", { name: "Add interview" }).click();
  await page.getByLabel("Organisation").fill("Acme Accountants");
  await page.getByLabel("Problem confirmed?").selectOption("yes");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("cell", { name: /Acme Accountants/ })).toBeVisible();

  // 13. Generate a productised solution blueprint and save a version.
  await page.goto(oppUrl);
  await page.getByRole("link", { name: "Create product blueprint" }).click();
  await page.getByRole("button", { name: "Create blueprint" }).click();
  await expect(page.getByText("Reusable components")).toBeVisible({ timeout: 30_000 });
  await page.getByPlaceholder(/Standardised onboarding/).fill("Priced to target model");
  await page.getByRole("button", { name: "Save as new version" }).click();
  await expect(page.getByRole("heading", { name: /v2/ })).toBeVisible({ timeout: 30_000 });

  // 14. Model financial returns.
  await page.goto("/financial");
  await expect(page.getByText("Year-end ARR (annualised)").first()).toBeVisible();
  await expect(page.getByText("Recurring revenue collected (yr 1)")).toBeVisible();
  await expect(page.getByText("Current model vs target productised model")).toBeVisible();

  // 15. Export an intelligence report.
  await page.goto(oppUrl);
  await page.getByRole("button", { name: "Assessment report" }).click();
  await expect(page).toHaveURL(/\/reports\//, { timeout: 30_000 });
  await expect(page.getByRole("heading", { name: "Executive summary" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Evidence and citations" })).toBeVisible();
  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "Markdown" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/\.md$/);
});
