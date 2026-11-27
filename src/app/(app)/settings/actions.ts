"use server";

import { createHash, randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { rateLimit, requireAdmin } from "@/lib/auth";
import { createUserClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { attempt } from "@/lib/action-result";
import { toJson } from "@/lib/json";
import type { Database } from "@/lib/supabase/database.types";
import {
  AiSettingsSchema,
  BudgetSettingsSchema,
  CommercialSettingsSchema,
  EmailSettingsSchema,
  GateSettingsSchema,
  PrivacySettingsSchema,
  ScoringSettingsSchema,
  SearchSettingsSchema,
} from "@/lib/settings";
import { validateCriteria, validateThresholds } from "@/lib/domain/scoring";
import { seedDemoWorkspace } from "@/lib/demo/seed";

const SECTIONS = {
  ai: AiSettingsSchema,
  search: SearchSettingsSchema,
  budgets: BudgetSettingsSchema,
  scoring: ScoringSettingsSchema,
  validation_gates: GateSettingsSchema,
  commercial: CommercialSettingsSchema,
  email: EmailSettingsSchema,
  privacy: PrivacySettingsSchema,
} as const;
type Section = keyof typeof SECTIONS;

export async function updateSettings(section: Section, value: unknown) {
  return attempt(async () => {
    const s = await requireAdmin();
    const key = z.enum(Object.keys(SECTIONS) as [Section, ...Section[]]).parse(section);
    const parsed = SECTIONS[key].parse(value);
    if (key === "scoring") {
      const errs = validateThresholds(parsed as z.infer<typeof ScoringSettingsSchema>);
      if (errs.length) throw new Error(errs[0]);
    }
    if (key === "ai" && (parsed as z.infer<typeof AiSettingsSchema>).provider === "test" && process.env.MI_ENABLE_TEST_PROVIDERS !== "true") {
      throw new Error("The offline test provider is only available in automated tests.");
    }
    const supabase = await createUserClient();
    const patch = { [key]: toJson(parsed), updated_at: new Date().toISOString(), updated_by: s.userId } as Database["public"]["Tables"]["mi_settings"]["Update"];
    const { error } = await supabase.from("mi_settings").update(patch).eq("org_id", s.org.id);
    if (error) throw new Error(error.message);
    revalidatePath("/", "layout");
  });
}

const CriterionInput = z.object({
  id: z.uuid().optional(),
  key: z.string().regex(/^[a-z0-9_]{2,48}$/, "Criterion keys use lowercase letters, numbers and underscores."),
  label: z.string().trim().min(2).max(80),
  description: z.string().max(500),
  weight: z.number().min(0).max(100),
  active: z.boolean(),
  sort_order: z.number().int(),
});

/** Criteria changes trigger a recalculation job so stored totals stay consistent. */
export async function saveCriteria(list: z.input<typeof CriterionInput>[]) {
  return attempt(async () => {
    const s = await requireAdmin();
    const items = z.array(CriterionInput).max(20).parse(list);
    const errs = validateCriteria(items);
    if (errs.length) throw new Error(errs[0]);
    const supabase = await createUserClient();
    for (const c of items) {
      const row = { org_id: s.org.id, key: c.key, label: c.label, description: c.description, weight: c.weight, active: c.active, sort_order: c.sort_order };
      const { error } = c.id
        ? await supabase.from("mi_scoring_criteria").update(row).eq("id", c.id).eq("org_id", s.org.id)
        : await supabase.from("mi_scoring_criteria").insert(row);
      if (error) throw new Error(error.message);
    }
    const { enqueueJob } = await import("@/lib/jobs/queue");
    const { kickWorker } = await import("@/lib/jobs/kick");
    await enqueueJob(createAdminClient(), { orgId: s.org.id, kind: "recalculate", mode: "firstlight", depth: "quick", objective: "Recalculate rankings after scoring criteria change", createdBy: s.userId });
    kickWorker();
    revalidatePath("/settings");
  });
}

export async function inviteMember(email: string, role: "admin" | "analyst" | "viewer") {
  return attempt(async () => {
    const s = await requireAdmin();
    await rateLimit(`invite:${s.userId}`, 20, 3600);
    const addr = z.email().parse(email.trim().toLowerCase());
    const r = z.enum(["admin", "analyst", "viewer"]).parse(role);
    const admin = createAdminClient();
    const appUrl = process.env.APP_URL ?? "http://localhost:3000";
    // Existing account: add membership directly.
    const { data: existing } = await admin.rpc("mi_find_user_by_email", { p_email: addr });
    if (existing) {
      await admin.from("mi_memberships").upsert({ org_id: s.org.id, user_id: existing, role: r }, { onConflict: "org_id,user_id" });
      revalidatePath("/settings");
      return "added";
    }
    const { error } = await admin.auth.admin.inviteUserByEmail(addr, {
      data: { mi_org_id: s.org.id, mi_role: r },
      redirectTo: `${appUrl}/auth/confirm`,
    });
    if (error) throw new Error(`Invite failed: ${error.message}`);
    revalidatePath("/settings");
    return "invited";
  });
}

export async function updateMemberRole(userId: string, role: "owner" | "admin" | "analyst" | "viewer") {
  return attempt(async () => {
    const s = await requireAdmin();
    const uid = z.uuid().parse(userId);
    const r = z.enum(["owner", "admin", "analyst", "viewer"]).parse(role);
    if (uid === s.userId) throw new Error("You cannot change your own role.");
    if (r === "owner" && s.role !== "owner") throw new Error("Only an owner can grant ownership.");
    const supabase = await createUserClient();
    const { error } = await supabase.from("mi_memberships").update({ role: r }).eq("org_id", s.org.id).eq("user_id", uid);
    if (error) throw new Error(error.message);
    revalidatePath("/settings");
  });
}

export async function removeMember(userId: string) {
  return attempt(async () => {
    const s = await requireAdmin();
    const uid = z.uuid().parse(userId);
    if (uid === s.userId) throw new Error("You cannot remove yourself.");
    const supabase = await createUserClient();
    await supabase.from("mi_memberships").delete().eq("org_id", s.org.id).eq("user_id", uid);
    revalidatePath("/settings");
  });
}

export async function createIntegrationToken(name: string) {
  return attempt(async () => {
    const s = await requireAdmin();
    const token = `fli_${randomBytes(32).toString("base64url")}`;
    const { error } = await createAdminClient().from("mi_integration_tokens").insert({
      org_id: s.org.id,
      name: z.string().trim().min(2).max(80).parse(name),
      token_hash: createHash("sha256").update(token).digest("hex"),
      created_by: s.userId,
    });
    if (error) throw new Error(error.message);
    revalidatePath("/settings");
    // Returned once; only the hash is stored.
    return token;
  });
}

export async function revokeIntegrationToken(id: string) {
  return attempt(async () => {
    const s = await requireAdmin();
    await createAdminClient().from("mi_integration_tokens").update({ revoked_at: new Date().toISOString() }).eq("id", z.uuid().parse(id)).eq("org_id", s.org.id);
    revalidatePath("/settings");
  });
}

export async function createDemoWorkspace() {
  return attempt(async () => {
    const s = await requireAdmin();
    await rateLimit(`demo:${s.userId}`, 3, 3600);
    const orgId = await seedDemoWorkspace(createAdminClient(), s.userId);
    revalidatePath("/", "layout");
    return orgId;
  });
}

/**
 * Make one tiny structured call to each configured model so the user can
 * confirm keys, model names and free-tier access before running research.
 */
export async function testAiConnection() {
  return attempt(async () => {
    const s = await requireAdmin();
    await rateLimit(`ai-test:${s.userId}`, 10, 3600);
    const { getOrgSettings } = await import("@/lib/org-data");
    const { resolveModels } = await import("@/lib/settings");
    const { getAiProvider } = await import("@/lib/ai/registry");
    const { tokenCostGbp } = await import("@/lib/domain/cost");
    const settings = await getOrgSettings(s.org.id);
    const models = resolveModels(settings.ai);
    const schema = z.object({ status: z.string(), sum: z.number() });
    const results: { tier: string; model: string; ok: boolean; detail: string }[] = [];
    let provider;
    try {
      provider = getAiProvider(settings.ai.provider);
    } catch (e) {
      return [{ tier: "provider", model: settings.ai.provider, ok: false, detail: e instanceof Error ? e.message : String(e) }];
    }
    for (const [tier, model] of [["Extraction", models.extraction], ["Synthesis", models.synthesis]] as const) {
      const started = Date.now();
      try {
        const r = await provider.generateStructured({
          system: "You are a connectivity test. Reply with the requested JSON only.",
          user: 'Return {"status":"ok","sum":N} where N is 2+3.',
          schema,
          schemaName: "connection_test",
          model,
          maxTokens: 2000,
          effort: "low",
        });
        const cost = tokenCostGbp(r.model, r.inputTokens, r.outputTokens, settings.ai.priceOverrides);
        await createAdminClient().from("mi_api_usage").insert({ org_id: s.org.id, provider: settings.ai.provider, model: r.model, kind: "llm", operation: "connection_test", input_tokens: r.inputTokens, output_tokens: r.outputTokens, cost_gbp: cost });
        const correct = r.data.sum === 5 ? "" : " (answered, but incorrectly)";
        results.push({ tier, model, ok: true, detail: `Responded in ${((Date.now() - started) / 1000).toFixed(1)}s as ${r.model}${correct}.` });
      } catch (e) {
        results.push({ tier, model, ok: false, detail: e instanceof Error ? e.message.slice(0, 400) : String(e) });
      }
    }
    return results;
  });
}
