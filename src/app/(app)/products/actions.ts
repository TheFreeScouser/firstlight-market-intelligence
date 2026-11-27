"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { assertOwned, rateLimit, requireWriter } from "@/lib/auth";
import { createUserClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { enqueueJob } from "@/lib/jobs/queue";
import { kickWorker } from "@/lib/jobs/kick";
import { attempt } from "@/lib/action-result";
import { toJson } from "@/lib/json";
import { getOrgSettings } from "@/lib/org-data";

const list = z.array(z.string().trim().min(1).max(300)).max(40);
export const BlueprintInput = z.object({
  name: z.string().trim().min(3).max(200),
  target_customer: z.string().max(1000),
  problem: z.string().max(3000),
  value_proposition: z.string().max(3000),
  standard_scope: z.string().max(5000),
  deliverables: list,
  technology: list,
  integrations: list,
  deployment_process: z.string().max(5000),
  components: z.array(z.object({ name: z.string().trim().min(1).max(200), kind: z.enum(["standard", "custom"]), hours: z.number().min(0).max(2000), notes: z.string().max(500).optional() })).max(60),
  operating_cost_monthly_gbp: z.number().min(0).max(1e6),
  development_cost_gbp: z.number().min(0).max(1e7),
  build_price_gbp: z.number().min(0).max(1e7),
  monthly_retainer_gbp: z.number().min(0).max(1e6),
  support_hours_monthly: z.number().min(0).max(1000),
  founder_share_pct: z.number().min(0).max(100),
  contractor_rate_gbp: z.number().min(0).max(5000),
  founder_weekly_capacity_hours: z.number().min(1).max(100),
  expected_customer_roi: z.string().max(3000),
  support_requirements: z.string().max(3000),
  data_protection: z.string().max(5000),
  limitations: list,
  is_template: z.boolean(),
  status: z.enum(["draft", "active", "archived"]),
});
export type BlueprintInputT = z.infer<typeof BlueprintInput>;

export async function createBlueprint(opportunityId: string | null, name: string) {
  return attempt(async () => {
    const s = await requireWriter();
    const supabase = await createUserClient();
    const settings = await getOrgSettings(s.org.id);
    let seed: Record<string, unknown> = {};
    if (opportunityId) {
      const { data: o } = await supabase.from("mi_opportunities").select("*").eq("id", z.uuid().parse(opportunityId)).eq("org_id", s.org.id).single();
      if (!o) throw new Error("Opportunity not found");
      seed = {
        opportunity_id: o.id,
        target_customer: o.target_customer,
        problem: o.customer_problem,
        value_proposition: o.proposed_solution ?? "",
        build_price_gbp: o.suggested_build_price_gbp ?? settings.commercial.targetBuildPrice,
        monthly_retainer_gbp: o.suggested_retainer_gbp ?? settings.commercial.targetRetainer,
        data_protection: o.regulatory_considerations ?? "",
        limitations: o.risks.slice(0, 5),
      };
    } else {
      seed = { build_price_gbp: settings.commercial.targetBuildPrice, monthly_retainer_gbp: settings.commercial.targetRetainer };
    }
    const { data, error } = await supabase
      .from("mi_product_blueprints")
      .insert({
        org_id: s.org.id,
        name: z.string().trim().min(3).max(200).parse(name),
        created_by: s.userId,
        components: toJson([
          { name: "Discovery & configuration workshop", kind: "standard", hours: 4 },
          { name: "Core automation module", kind: "standard", hours: 12 },
          { name: "Client-specific integration", kind: "custom", hours: 8 },
          { name: "Testing, handover & training", kind: "standard", hours: 4 },
        ]),
        change_note: "Initial version",
        ...seed,
      })
      .select("id")
      .single();
    if (error || !data) throw new Error(error?.message ?? "Could not create blueprint");
    revalidatePath("/products");
    return data.id;
  });
}

/** Version control: saving always creates a new version in the same lineage. */
export async function saveBlueprintVersion(fromId: string, input: BlueprintInputT, changeNote: string) {
  return attempt(async () => {
    const s = await requireWriter();
    const v = BlueprintInput.parse(input);
    const supabase = await createUserClient();
    const { data: from } = await supabase.from("mi_product_blueprints").select("lineage_id, opportunity_id, productisation_review").eq("id", z.uuid().parse(fromId)).eq("org_id", s.org.id).single();
    if (!from) throw new Error("Blueprint not found");
    const { data: latest } = await supabase.from("mi_product_blueprints").select("version").eq("lineage_id", from.lineage_id).order("version", { ascending: false }).limit(1).single();
    const { data, error } = await supabase
      .from("mi_product_blueprints")
      .insert({
        ...v,
        components: toJson(v.components),
        org_id: s.org.id,
        lineage_id: from.lineage_id,
        opportunity_id: from.opportunity_id,
        version: (latest?.version ?? 0) + 1,
        change_note: z.string().trim().min(3, "Describe what changed in this version.").max(500).parse(changeNote),
        productisation_review: from.productisation_review,
        created_by: s.userId,
      })
      .select("id")
      .single();
    if (error || !data) throw new Error(error?.message ?? "Save failed");
    revalidatePath("/products");
    return data.id;
  });
}

export async function requestProductisationReview(blueprintId: string) {
  return attempt(async () => {
    const s = await requireWriter();
    const id = z.uuid().parse(blueprintId);
    await assertOwned("mi_product_blueprints", id, s.org.id);
    await rateLimit(`productisation:${s.userId}`, 10, 3600);
    const { job, needsApproval } = await enqueueJob(createAdminClient(), {
      orgId: s.org.id,
      kind: "productisation_review",
      mode: "firstlight",
      depth: "standard",
      objective: "Productisation review of product blueprint",
      filters: { blueprint_id: id },
      createdBy: s.userId,
    });
    if (!needsApproval) kickWorker();
    return job.id;
  });
}
