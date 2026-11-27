import { writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { config } from "dotenv";
import { createClient } from "@supabase/supabase-js";

config({ path: ".env.local" });

export default async function globalSetup() {
  const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });
  const suffix = randomUUID().slice(0, 8);
  const { data: org, error } = await admin.from("mi_organisations").insert({ name: `E2E ${suffix}`, slug: `e2e-${suffix}` }).select("id").single();
  if (error) throw error;
  await admin
    .from("mi_settings")
    .update({
      ai: { provider: "test" },
      search: { provider: "test", useGovUk: false, useContractsFinder: false, useFindATender: false, useCompaniesHouse: false },
      budgets: { dailyLimitGbp: 100, monthlyLimitGbp: 1000, perJobDefaultGbp: 20, approvalThresholdGbp: 10 },
    })
    .eq("org_id", org.id);
  const email = `e2e-${suffix}@example.test`;
  const password = `E2e-${randomUUID()}`;
  const { error: uErr } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { mi_org_id: org.id, mi_role: "owner" } });
  if (uErr) throw uErr;
  writeFileSync("e2e/.auth.json", JSON.stringify({ email, password, orgId: org.id }));
}
