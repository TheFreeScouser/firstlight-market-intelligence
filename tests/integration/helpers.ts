import { randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { createAdminClient } from "@/lib/supabase/admin";

export const admin = () => createAdminClient();

export async function createOrg(name = "Test Org") {
  const slug = `test-${randomUUID().slice(0, 8)}`;
  const { data, error } = await admin().from("mi_organisations").insert({ name, slug }).select("*").single();
  if (error) throw error;
  return data;
}

export async function useTestProviders(orgId: string) {
  await admin()
    .from("mi_settings")
    .update({
      ai: { provider: "test" },
      search: { provider: "test", useGovUk: false, useContractsFinder: false, useFindATender: false, useCompaniesHouse: false },
      budgets: { dailyLimitGbp: 100, monthlyLimitGbp: 1000, perJobDefaultGbp: 50, approvalThresholdGbp: 40 },
    })
    .eq("org_id", orgId);
}

export async function createUser(orgId: string | null, role: "owner" | "admin" | "analyst" | "viewer" = "analyst") {
  const email = `user-${randomUUID().slice(0, 8)}@example.test`;
  const password = `Pw-${randomUUID()}`;
  const { data, error } = await admin().auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: orgId ? { mi_org_id: orgId, mi_role: role } : {},
  });
  if (error || !data.user) throw error ?? new Error("no user");
  const client = createClient<Database>(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error: signInError } = await client.auth.signInWithPassword({ email, password });
  if (signInError) throw signInError;
  return { id: data.user.id, email, password, client };
}
