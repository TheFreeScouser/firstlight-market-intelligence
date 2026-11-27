/**
 * FirstLight Outreach integration interface (brief §22).
 *
 * Workflow: opportunity → ICP export → Outreach finds prospects →
 * conversation outcomes POSTed back → stored as customer-validated evidence
 * and validation records → opportunity re-scored.
 *
 * The ICP schema maps onto First Light Outreach's `flo_prospects` columns
 * (industry, company_size, region/location, job_title) so prospects can be
 * filtered without changing the Outreach application.
 */
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";

export const ICP_SCHEMA_VERSION = "firstlight.icp.v1";

export interface IdealCustomerProfile {
  schema: typeof ICP_SCHEMA_VERSION;
  generated_at: string;
  source: { system: "firstlight-market-intelligence"; opportunity_id: string; opportunity_name: string; market: string | null };
  target_industries: string[];
  company_size: string | null;
  turnover_band: string | null;
  geography: string[];
  decision_maker_roles: { role: string; basis: "customer_interviews" | "suggested_unverified" }[];
  customer_pain_points: string[];
  qualification_criteria: string[];
  disqualification_criteria: string[];
  proposed_offering: { summary: string | null; build_price_gbp: number | null; monthly_retainer_gbp: number | null; pricing_basis: "financial_estimate" };
  outreach_mapping: { flo_prospects: { industry: string[]; company_size: string | null; region: string[]; job_title_keywords: string[] } };
  evidence_status: { score: number | null; score_coverage_pct: number | null; evidence_confidence: number | null; validation_stage: string; caveat: string };
}

type Client = SupabaseClient<Database>;

export async function buildIcp(client: Client, orgId: string, opportunityId: string): Promise<IdealCustomerProfile | null> {
  const { data: o } = await client.from("mi_opportunities").select("*, mi_markets(name, customer_segment, geography)").eq("id", opportunityId).eq("org_id", orgId).maybeSingle();
  if (!o) return null;
  const market = o.mi_markets as unknown as { name: string; customer_segment: string | null; geography: string } | null;
  const { data: job } = o.job_id ? await client.from("mi_research_jobs").select("filters").eq("id", o.job_id).maybeSingle() : { data: null };
  const filters = (job?.filters ?? {}) as Record<string, string | undefined>;
  const { data: interviews } = await client.from("mi_customer_interviews").select("interviewee_role, has_buying_authority, problem_confirmed").eq("opportunity_id", o.id);
  const confirmedRoles = [...new Set((interviews ?? []).filter((i) => i.interviewee_role && (i.has_buying_authority || i.problem_confirmed)).map((i) => i.interviewee_role!.trim()))];
  const suggestedRoles = ["Managing Director", "Operations Director", "Practice Manager", "Finance Director", "Head of Operations"].filter((r) => !confirmedRoles.some((c) => c.toLowerCase() === r.toLowerCase()));
  const roles = [
    ...confirmedRoles.map((role) => ({ role, basis: "customer_interviews" as const })),
    ...suggestedRoles.slice(0, confirmedRoles.length >= 2 ? 0 : 3).map((role) => ({ role, basis: "suggested_unverified" as const })),
  ];
  const industries = [o.industry, filters.industry, filters.sub_industry].filter((x): x is string => Boolean(x && x.trim()));
  const geography = [...new Set([o.geography, market?.geography, filters.region].filter((x): x is string => Boolean(x)))];
  const pains = [o.customer_problem, o.current_workaround ? `Current workaround: ${o.current_workaround}` : null, o.problem_cost_estimate ? `Estimated cost: ${o.problem_cost_estimate}` : null].filter((x): x is string => Boolean(x));
  return {
    schema: ICP_SCHEMA_VERSION,
    generated_at: new Date().toISOString(),
    source: { system: "firstlight-market-intelligence", opportunity_id: o.id, opportunity_name: o.name, market: market?.name ?? null },
    target_industries: [...new Set(industries)],
    company_size: filters.company_size ?? null,
    turnover_band: filters.annual_turnover ?? null,
    geography,
    decision_maker_roles: roles,
    customer_pain_points: pains,
    qualification_criteria: [
      `Matches target customer: ${o.target_customer}`,
      "Currently experiences the problem (ask about the last occurrence)",
      "Already spends time or money on a workaround",
      "Contact has budget authority or can introduce the budget holder",
    ],
    disqualification_criteria: ["Problem not experienced in the last 3 months", "No budget owner reachable", "Already locked into a long-term supplier contract"],
    proposed_offering: { summary: o.proposed_solution, build_price_gbp: o.suggested_build_price_gbp, monthly_retainer_gbp: o.suggested_retainer_gbp, pricing_basis: "financial_estimate" },
    outreach_mapping: {
      flo_prospects: { industry: [...new Set(industries)], company_size: filters.company_size ?? null, region: geography, job_title_keywords: roles.map((r) => r.role) },
    },
    evidence_status: {
      score: o.user_score ?? o.ai_score,
      score_coverage_pct: o.score_coverage,
      evidence_confidence: o.evidence_confidence,
      validation_stage: o.validation_stage,
      caveat: "Profile derived from research estimates; use outreach conversations to validate. Roles marked suggested_unverified are not evidence-based.",
    },
  };
}

export function icpToCsvRows(icp: IdealCustomerProfile): [string, string][] {
  return [
    ["schema", icp.schema],
    ["opportunity_id", icp.source.opportunity_id],
    ["opportunity_name", icp.source.opportunity_name],
    ["target_industries", icp.target_industries.join("; ")],
    ["company_size", icp.company_size ?? ""],
    ["turnover_band", icp.turnover_band ?? ""],
    ["geography", icp.geography.join("; ")],
    ["decision_maker_roles", icp.decision_maker_roles.map((r) => `${r.role} (${r.basis})`).join("; ")],
    ["customer_pain_points", icp.customer_pain_points.join("; ")],
    ["qualification_criteria", icp.qualification_criteria.join("; ")],
    ["disqualification_criteria", icp.disqualification_criteria.join("; ")],
    ["proposed_offering", icp.proposed_offering.summary ?? ""],
    ["build_price_gbp_estimate", String(icp.proposed_offering.build_price_gbp ?? "")],
    ["monthly_retainer_gbp_estimate", String(icp.proposed_offering.monthly_retainer_gbp ?? "")],
    ["validation_stage", icp.evidence_status.validation_stage],
  ];
}

/** Payload Outreach POSTs back. Personal data is optional and never sent to AI providers. */
export const OutreachFeedbackSchema = z.object({
  opportunity_id: z.uuid(),
  external_id: z.string().min(1).max(200),
  outcome: z.enum(["no_response", "conversation", "problem_confirmed", "problem_denied", "proposal_requested", "proposal_sent", "won", "lost"]),
  organisation_name: z.string().min(1).max(200),
  contact_role: z.string().max(200).optional(),
  problem_confirmed: z.boolean().optional(),
  willingness_to_pay: z.enum(["unknown", "none", "verbal_interest", "strong_interest", "committed"]).optional(),
  current_spend_gbp: z.number().min(0).max(10_000_000).optional(),
  notes: z.string().max(4000).optional(),
  occurred_at: z.iso.datetime().optional(),
});
export type OutreachFeedback = z.infer<typeof OutreachFeedbackSchema>;
