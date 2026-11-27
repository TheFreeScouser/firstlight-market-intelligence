"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireWriter } from "@/lib/auth";
import { createUserClient } from "@/lib/supabase/server";
import { rescoreOpportunity } from "@/lib/opportunities/rescore";
import { getOrgSettings } from "@/lib/org-data";
import { attempt } from "@/lib/action-result";

const opt = (max: number) => z.string().trim().max(max).optional().transform((v) => (v ? v : null));
const optNum = z.union([z.number(), z.nan(), z.null(), z.undefined()]).transform((v) => (v === undefined || v === null || Number.isNaN(v) ? null : v)).pipe(z.number().min(0).max(1e8).nullable());
const optBool = z.enum(["", "yes", "no"]).optional().transform((v) => (v === "yes" ? true : v === "no" ? false : null));
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().transform((v) => v ?? null);

const Interview = z.object({
  interview_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  organisation_name: z.string().trim().min(1).max(200),
  interviewee_name: opt(200),
  interviewee_role: opt(200),
  contact_email: z.union([z.email(), z.literal("")]).optional().transform((v) => (v ? v : null)),
  contact_phone: opt(50),
  consent_recorded: z.boolean(),
  is_relevant: z.boolean(),
  problem_confirmed: optBool,
  problem_severity: optNum.pipe(z.number().max(10).nullable()),
  problem_frequency: opt(200),
  current_spend_gbp: optNum,
  existing_solution: opt(1000),
  budget_available: optBool,
  has_buying_authority: optBool,
  willingness_to_pay: z.enum(["unknown", "none", "verbal_interest", "strong_interest", "committed"]),
  pricing_feedback: opt(2000),
  notes: opt(5000),
});

const Experiment = z.object({
  kind: z.enum(["customer_discovery", "mvp", "pricing", "landing_page", "pilot", "other"]),
  hypothesis: z.string().trim().min(5).max(1000),
  method: opt(2000),
  success_metric: z.string().trim().min(3).max(500),
  status: z.enum(["planned", "running", "passed", "failed", "inconclusive"]),
  result: opt(2000),
  learning: opt(2000),
  started_at: date,
  ended_at: date,
});

const Proposal = z.object({
  customer_name: z.string().trim().min(1).max(200),
  build_value_gbp: optNum,
  monthly_retainer_gbp: optNum,
  sent_at: date,
  status: z.enum(["draft", "sent", "accepted", "rejected", "expired"]),
  letter_of_intent: z.boolean(),
  deposit_gbp: optNum,
  rejection_reason: opt(2000),
  notes: opt(2000),
});

const Pilot = z.object({
  customer_name: z.string().trim().min(1).max(200),
  fee_gbp: z.number().min(0).max(1e7),
  delivery_hours: optNum,
  delivery_cost_gbp: optNum,
  start_date: date,
  end_date: date,
  status: z.enum(["planned", "active", "completed", "cancelled"]),
  outcome: z.enum(["pending", "successful", "unsuccessful"]),
  notes: opt(2000),
});

const SCHEMAS = { mi_customer_interviews: Interview, mi_validation_experiments: Experiment, mi_commercial_proposals: Proposal, mi_paid_pilots: Pilot } as const;
type Table = keyof typeof SCHEMAS;

async function ownedOpportunity(opportunityId: string, orgId: string) {
  const supabase = await createUserClient();
  const { data } = await supabase.from("mi_opportunities").select("id").eq("id", z.uuid().parse(opportunityId)).eq("org_id", orgId).maybeSingle();
  if (!data) throw new Error("Opportunity not found");
  return supabase;
}

export async function saveValidationRecord(table: Table, opportunityId: string, values: Record<string, unknown>, recordId?: string) {
  return attempt(async () => {
    const s = await requireWriter();
    const schema = SCHEMAS[z.enum(["mi_customer_interviews", "mi_validation_experiments", "mi_commercial_proposals", "mi_paid_pilots"]).parse(table)];
    const v = schema.parse(values);
    const supabase = await ownedOpportunity(opportunityId, s.org.id);
    if (recordId) {
      const { error } = await supabase.from(table).update(v as never).eq("id", z.uuid().parse(recordId)).eq("opportunity_id", opportunityId);
      if (error) throw new Error(error.message);
    } else {
      const { error } = await supabase.from(table).insert({ ...(v as object), org_id: s.org.id, opportunity_id: opportunityId, created_by: s.userId } as never);
      if (error) throw new Error(error.message);
    }
    // Customer evidence can change the opportunity's evidential standing.
    if (table === "mi_customer_interviews" && (v as z.infer<typeof Interview>).problem_confirmed !== null) {
      const iv = v as z.infer<typeof Interview>;
      const { data: ev } = await supabase
        .from("mi_evidence")
        .insert({
          org_id: s.org.id,
          claim: `Customer interview (${iv.interviewee_role ?? "contact"}, ${iv.interview_date}): problem ${iv.problem_confirmed ? "confirmed" : "not confirmed"}${iv.current_spend_gbp ? `; current spend £${iv.current_spend_gbp}` : ""}; willingness to pay: ${iv.willingness_to_pay.replace(/_/g, " ")}.`,
          evidence_type: "customer_validated",
          category: "customer_pain",
          confidence: "high",
          retrieved_at: new Date().toISOString(),
          extracted_by: "Customer validation",
          created_by: s.userId,
        })
        .select("id")
        .single();
      if (ev) await supabase.from("mi_opportunity_evidence").insert({ opportunity_id: opportunityId, evidence_id: ev.id, org_id: s.org.id, role: iv.problem_confirmed ? "demand" : "contradicts" });
      const settings = await getOrgSettings(s.org.id);
      await rescoreOpportunity(supabase, s.org.id, opportunityId, settings.scoring);
    }
    revalidatePath(`/validation/${opportunityId}`);
  });
}

export async function deleteValidationRecord(table: Table, opportunityId: string, recordId: string) {
  return attempt(async () => {
    const s = await requireWriter();
    const t = z.enum(["mi_customer_interviews", "mi_validation_experiments", "mi_commercial_proposals", "mi_paid_pilots"]).parse(table);
    const supabase = await ownedOpportunity(opportunityId, s.org.id);
    await supabase.from(t).delete().eq("id", z.uuid().parse(recordId)).eq("opportunity_id", opportunityId);
    revalidatePath(`/validation/${opportunityId}`);
  });
}
