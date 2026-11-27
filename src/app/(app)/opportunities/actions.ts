"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireWriter } from "@/lib/auth";
import { createUserClient } from "@/lib/supabase/server";
import { rescoreOpportunity } from "@/lib/opportunities/rescore";
import { evaluateGates, checkStageTransition, VALIDATION_STAGES, type ValidationStage } from "@/lib/domain/validation";
import { getOrgSettings } from "@/lib/org-data";
import { ActionError, attempt } from "@/lib/action-result";

const Uuid = z.uuid();

export async function setUserScore(opportunityId: string, criterionKey: string, score: number | null, rationale: string) {
  return attempt(async () => {  const s = await requireWriter();
  const id = Uuid.parse(opportunityId);
  const key = z.string().regex(/^[a-z0-9_]{2,48}$/).parse(criterionKey);
  const value = score === null ? null : z.number().min(0).max(10).parse(score);
  const why = z.string().trim().min(3, "Explain the adjustment (it is recorded in the audit trail).").max(1000).parse(rationale);
  const supabase = await createUserClient();
  const { data: opp } = await supabase.from("mi_opportunities").select("id").eq("id", id).eq("org_id", s.org.id).maybeSingle();
  if (!opp) throw new Error("Opportunity not found");
  const { data: existing } = await supabase.from("mi_opportunity_scores").select("id").eq("opportunity_id", id).eq("criterion_key", key).maybeSingle();
  if (existing) {
    const { error } = await supabase.from("mi_opportunity_scores").update({ user_score: value, user_rationale: why, updated_by: s.userId }).eq("id", existing.id);
    if (error) throw new Error(error.message);
  } else {
    const { error } = await supabase.from("mi_opportunity_scores").insert({ org_id: s.org.id, opportunity_id: id, criterion_key: key, user_score: value, user_rationale: why, updated_by: s.userId });
    if (error) throw new Error(error.message);
  }
  const settings = await getOrgSettings(s.org.id);
  await rescoreOpportunity(supabase, s.org.id, id, settings.scoring);
  revalidatePath(`/opportunities/${id}`);  });
}

export async function changeStage(opportunityId: string, toStage: string, overrideReason?: string) {
  return attempt(async () => {  const s = await requireWriter();
  const id = Uuid.parse(opportunityId);
  const to = z.enum([...VALIDATION_STAGES, "rejected"] as [string, ...string[]]).parse(toStage) as ValidationStage;
  const supabase = await createUserClient();
  const { data: opp } = await supabase.from("mi_opportunities").select("id, validation_stage").eq("id", id).eq("org_id", s.org.id).single();
  if (!opp) throw new Error("Opportunity not found");
  const settings = await getOrgSettings(s.org.id);
  const [{ data: interviews }, { data: proposals }, { data: pilots }, { count: blueprints }] = await Promise.all([
    supabase.from("mi_customer_interviews").select("organisation_name, is_relevant, problem_confirmed, willingness_to_pay").eq("opportunity_id", id),
    supabase.from("mi_commercial_proposals").select("customer_name, status, letter_of_intent, deposit_gbp").eq("opportunity_id", id),
    supabase.from("mi_paid_pilots").select("customer_name, fee_gbp, delivery_cost_gbp, status, outcome").eq("opportunity_id", id),
    supabase.from("mi_product_blueprints").select("id", { count: "exact", head: true }).eq("opportunity_id", id),
  ]);
  const gates = evaluateGates(
    settings.validation_gates,
    (interviews ?? []) as never,
    (proposals ?? []).map((p) => ({ ...p, deposit_gbp: p.deposit_gbp === null ? null : Number(p.deposit_gbp) })) as never,
    (pilots ?? []).map((p) => ({ ...p, fee_gbp: Number(p.fee_gbp), delivery_cost_gbp: p.delivery_cost_gbp === null ? null : Number(p.delivery_cost_gbp) })) as never,
  );
  const check = checkStageTransition(opp.validation_stage as ValidationStage, to, { gatesPassed: gates.allPassed, hasBlueprint: (blueprints ?? 0) > 0 });
  if (!check.allowed) {
    if (!check.requiresOverride) throw new Error(check.reasons.join(" "));
    const reason = (overrideReason ?? "").trim();
    if (reason.length < 15) throw new ActionError(`${check.reasons.join(" ")} To override, give a written justification (15+ characters).`, "needs_override");
    await supabase.from("mi_opportunity_events").insert({ org_id: s.org.id, opportunity_id: id, kind: "note", note: `Gate override to ${to}: ${reason}`, created_by: s.userId });
  }
  const { error } = await supabase.from("mi_opportunities").update({ validation_stage: to }).eq("id", id);
  if (error) throw new Error(error.message);
  revalidatePath(`/opportunities/${id}`);
  revalidatePath("/validation");  });
}

export async function addOpportunityNote(opportunityId: string, note: string) {
  return attempt(async () => {  const s = await requireWriter();
  const supabase = await createUserClient();
  await supabase.from("mi_opportunity_events").insert({ org_id: s.org.id, opportunity_id: Uuid.parse(opportunityId), kind: "note", note: z.string().trim().min(1).max(2000).parse(note), created_by: s.userId });
  revalidatePath(`/opportunities/${opportunityId}`);  });
}

export async function archiveOpportunity(opportunityId: string) {
  return attempt(async () => {  const s = await requireWriter();
  const supabase = await createUserClient();
  await supabase.from("mi_opportunities").update({ archived: true }).eq("id", Uuid.parse(opportunityId)).eq("org_id", s.org.id);
  revalidatePath("/opportunities");
  redirect("/opportunities");  });
}

export async function updateMatrixPosition(opportunityId: string, ease: number | null, money: number | null, profit: number | null) {
  return attempt(async () => {  const s = await requireWriter();
  const supabase = await createUserClient();
  const n = (v: number | null) => (v === null ? null : z.number().min(0).max(10).parse(v));
  await supabase
    .from("mi_opportunities")
    .update({ ease_score: n(ease), money_score: n(money), annual_profit_potential_gbp: profit === null ? null : z.number().min(0).max(1e9).parse(profit), ease_rationale: "Adjusted by user", money_rationale: "Adjusted by user" })
    .eq("id", Uuid.parse(opportunityId))
    .eq("org_id", s.org.id);
  revalidatePath(`/opportunities/${opportunityId}`);
  revalidatePath("/matrix");  });
}
