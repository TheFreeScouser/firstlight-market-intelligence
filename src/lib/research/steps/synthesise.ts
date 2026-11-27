/**
 * Synthesis: opportunities → commercial → red team → finalise → executive report.
 */
import { toJson } from "@/lib/json";
import type { Json } from "@/lib/supabase/database.types";
import { DEPTH_PROFILES, type ResearchDepth } from "@/lib/domain/cost";
import { CLASSIFICATION_LABELS, type ScoreClassification } from "@/lib/domain/scoring";
import { rescoreOpportunity } from "@/lib/opportunities/rescore";
import { buildOpportunityReport } from "@/lib/reports/build";
import { CommercialSchema, ExecutiveSchema, OpportunitySchema, RedTeamSchema } from "../schemas";
import { SYSTEM } from "../prompts";
import type { RunContext } from "../context";
import { filterIds, loadRegister, renderRegister } from "../evidence-register";
import { jobBrief } from "./gather";

/** Criteria that must be grounded in evidence; without it they stay unknown. */
export const EVIDENCE_REQUIRED_CRITERIA = new Set(["customer_demand", "competitor_gap", "willingness_to_pay", "market_growth"]);

/** An opportunity must describe a segment and an expensive problem, not merely an industry. */
export function isSpecificOpportunity(o: { name: string; target_customer: string; customer_problem: string }): boolean {
  const words = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;
  return words(o.name) >= 5 && words(o.target_customer) >= 3 && words(o.customer_problem) >= 6;
}

async function opportunitiesForJob(ctx: RunContext) {
  const ids = ctx.state.opportunityIds ?? [];
  if (ids.length === 0) return [];
  const { data } = await ctx.admin
    .from("mi_opportunities")
    .select("*")
    .in("id", ids);
  return (data ?? []).sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
}

function opportunityDigest(opps: Awaited<ReturnType<typeof opportunitiesForJob>>, scores: Map<string, { key: string; ai: number | null }[]>) {
  return opps
    .map((o, i) =>
      [
        `## Opportunity index ${i}: ${o.name}`,
        `Target customer: ${o.target_customer}`,
        `Problem: ${o.customer_problem}`,
        `Workaround: ${o.current_workaround ?? "unknown"}`,
        `Proposed solution: ${o.proposed_solution ?? ""}`,
        `Demand: ${o.demand_summary ?? ""}`,
        `Supply gap: ${o.supply_gap_summary ?? ""}`,
        `Assumptions: ${(o.key_assumptions ?? []).join("; ")}`,
        `Criterion scores: ${(scores.get(o.id) ?? []).map((s) => `${s.key}=${s.ai ?? "unknown"}`).join(", ")}`,
        o.suggested_build_price_gbp ? `Suggested pricing: build £${o.suggested_build_price_gbp}, retainer £${o.suggested_retainer_gbp ?? "?"}/month` : "",
      ]
        .filter(Boolean)
        .join("\n"),
    )
    .join("\n\n");
}

export async function stepOpportunities(ctx: RunContext) {
  const register = await loadRegister(ctx);
  const valid = new Set(register.map((r) => r.id));
  const { data: criteria } = await ctx.admin.from("mi_scoring_criteria").select("key, label, description, weight").eq("org_id", ctx.orgId).eq("active", true).order("sort_order");
  const profile = DEPTH_PROFILES[ctx.job.depth as ResearchDepth];
  const problems = JSON.stringify(ctx.state.customerProblems ?? []).slice(0, 6000);

  const out = await ctx.callAgent({
    agent: "Opportunity Analyst",
    step: "opportunities",
    tier: "synthesis",
    schema: OpportunitySchema,
    schemaName: "opportunity_discovery",
    system: SYSTEM.opportunityAnalyst,
    user: [
      jobBrief(ctx, ""),
      `Demand summary (prior agent, inference): ${String(ctx.state.demandSummary ?? "n/a")}`,
      `Customer problems identified (prior agent): ${problems}`,
      `Supply classification (prior agent): ${String(ctx.state.supplyClassification ?? "unknown")} — ${String(ctx.state.supplyRationale ?? "")}`,
      `Evidence gaps noted: ${JSON.stringify(ctx.state.evidenceGaps ?? [])}`,
      `Scoring criteria (score each 0–10 or null; keys must match):\n${(criteria ?? []).map((c) => `- ${c.key}: ${c.label} — ${c.description}`).join("\n")}`,
      `Return at most ${profile.maxOpportunities} opportunities, best first. Fewer, well-evidenced opportunities are better than many weak ones.`,
      renderRegister(register),
    ].join("\n\n"),
    maxTokens: 16_000,
  });

  const criteriaKeys = new Set((criteria ?? []).map((c) => c.key));
  const ids: string[] = [];
  let rejected = 0;
  for (const o of out.opportunities.slice(0, profile.maxOpportunities)) {
    if (!isSpecificOpportunity(o)) {
      rejected++;
      await ctx.log("warn", `Rejected non-specific opportunity "${o.name.slice(0, 80)}".`);
      continue;
    }
    const demandIds = filterIds(o.demand_evidence_ids, valid);
    const supplyIds = filterIds(o.supply_evidence_ids, valid);
    const { data: opp } = await ctx.admin
      .from("mi_opportunities")
      .insert({
        org_id: ctx.orgId,
        market_id: ctx.job.market_id,
        job_id: ctx.job.id,
        name: o.name.slice(0, 300),
        industry: o.industry,
        geography: ((ctx.job.filters as Record<string, unknown>)?.region as string) || "United Kingdom",
        target_customer: o.target_customer,
        customer_problem: o.customer_problem,
        current_workaround: o.current_workaround,
        problem_cost_estimate: o.problem_cost_estimate ? `${o.problem_cost_estimate}${o.problem_cost_basis ? ` (basis: ${o.problem_cost_basis})` : ""}` : null,
        demand_summary: o.demand_summary,
        supply_gap_summary: o.supply_gap_summary,
        proposed_solution: o.proposed_solution,
        regulatory_considerations: o.regulatory_considerations,
        recurring_revenue_potential: o.recurring_revenue_potential,
        market_size_estimate: o.market_size_estimate && o.market_size_basis ? o.market_size_estimate : null,
        market_size_basis: o.market_size_estimate && o.market_size_basis ? o.market_size_basis : null,
        key_assumptions: o.key_assumptions.slice(0, 12),
        risks: o.risks.slice(0, 12),
        competing_explanations: toJson(o.competing_explanations),
        recommended_validation: o.recommended_validation.slice(0, 12),
        validation_stage: "researched",
      })
      .select("id")
      .single();
    if (!opp) continue;
    ids.push(opp.id);

    const links = [
      ...demandIds.map((evidence_id) => ({ opportunity_id: opp.id, evidence_id, org_id: ctx.orgId, role: "demand" })),
      ...supplyIds.filter((id) => !demandIds.includes(id)).map((evidence_id) => ({ opportunity_id: opp.id, evidence_id, org_id: ctx.orgId, role: "supply" })),
    ];
    const scoreRows = o.criterion_scores
      .filter((s) => criteriaKeys.has(s.key))
      .map((s) => {
        const evIds = filterIds(s.evidence_ids, valid);
        const ungrounded = EVIDENCE_REQUIRED_CRITERIA.has(s.key) && evIds.length === 0;
        return {
          org_id: ctx.orgId,
          opportunity_id: opp.id,
          criterion_key: s.key,
          ai_score: ungrounded ? null : s.score,
          rationale: ungrounded && s.score !== null ? `Insufficient evidence (AI suggested ${s.score}/10 without citing evidence). ${s.rationale}` : s.rationale,
          evidence_ids: evIds,
          confidence: s.confidence,
        };
      });
    for (const s of scoreRows) for (const evidence_id of s.evidence_ids) {
      if (!links.some((l) => l.evidence_id === evidence_id)) links.push({ opportunity_id: opp.id, evidence_id, org_id: ctx.orgId, role: "support" });
    }
    if (links.length > 0) await ctx.admin.from("mi_opportunity_evidence").insert(links);
    if (scoreRows.length > 0) await ctx.admin.from("mi_opportunity_scores").insert(scoreRows);

    // Link demand signals that share evidence with this opportunity.
    const signalIds = ctx.state.signalIds ?? [];
    if (signalIds.length > 0 && links.length > 0) {
      const { data: shared } = await ctx.admin
        .from("mi_demand_signal_evidence")
        .select("signal_id")
        .in("signal_id", signalIds)
        .in("evidence_id", links.map((l) => l.evidence_id));
      const uniq = [...new Set((shared ?? []).map((s) => s.signal_id))];
      if (uniq.length > 0) await ctx.admin.from("mi_opportunity_signals").insert(uniq.map((signal_id) => ({ opportunity_id: opp.id, signal_id, org_id: ctx.orgId })));
    }
  }
  ctx.state.opportunityIds = ids;
  ctx.state.rejectedIdeas = out.rejected_ideas;
  await ctx.log("info", `Created ${ids.length} opportunit${ids.length === 1 ? "y" : "ies"}; rejected ${rejected} non-specific idea(s).`);
}

async function scoreMap(ctx: RunContext, ids: string[]) {
  const { data } = await ctx.admin.from("mi_opportunity_scores").select("opportunity_id, criterion_key, ai_score").in("opportunity_id", ids);
  const map = new Map<string, { key: string; ai: number | null }[]>();
  for (const s of data ?? []) {
    const list = map.get(s.opportunity_id) ?? [];
    list.push({ key: s.criterion_key, ai: s.ai_score === null ? null : Number(s.ai_score) });
    map.set(s.opportunity_id, list);
  }
  return map;
}

export async function stepCommercial(ctx: RunContext) {
  const opps = await opportunitiesForJob(ctx);
  if (opps.length === 0) return;
  const c = ctx.settings.commercial;
  const out = await ctx.callAgent({
    agent: "Commercial Analyst",
    step: "commercial",
    tier: "synthesis",
    schema: CommercialSchema,
    schemaName: "commercial_analysis",
    system: SYSTEM.commercialAnalyst,
    user: [
      jobBrief(ctx, ""),
      ctx.job.mode === "firstlight"
        ? `Configured commercial hypotheses (not validated): audit £${c.auditPrice}; current build £${c.currentBuildPrice} + £${c.currentRetainer}/month; target build £${c.targetBuildPrice} + £${c.targetRetainer}/month; ~${c.standardisationTargetPct}% standardised delivery; founder capacity ~${c.founderWeeklyHours} h/week.`
        : "",
      opportunityDigest(opps, await scoreMap(ctx, opps.map((o) => o.id))),
    ]
      .filter(Boolean)
      .join("\n\n"),
    maxTokens: 8000,
  });
  for (const a of out.assessments) {
    const o = opps[a.opportunity_index];
    if (!o) continue;
    const positive = (n: number | null) => (n === null || !Number.isFinite(n) || n < 0 ? null : n);
    await ctx.admin
      .from("mi_opportunities")
      .update({
        suggested_build_price_gbp: positive(a.suggested_build_price_gbp),
        suggested_retainer_gbp: positive(a.suggested_retainer_gbp),
        pricing_rationale: `${a.pricing_rationale} [Financial estimate — assumptions: ${a.assumptions.join("; ")}]`,
        delivery_hours_estimate: positive(a.delivery_hours_estimate),
        delivery_effort: a.delivery_effort,
        required_capital_gbp: positive(a.required_capital_gbp),
        founder_hours_estimate: positive(a.founder_hours_estimate),
        annual_profit_potential_gbp: positive(a.annual_profit_potential_gbp),
        ease_score: a.ease_score,
        money_score: a.money_score,
        ease_rationale: a.ease_rationale,
        money_rationale: `${a.money_rationale} (Profit basis: ${a.profit_basis})`,
      })
      .eq("id", o.id);
  }
  await ctx.log("info", `Commercial estimates recorded for ${out.assessments.length} opportunit${out.assessments.length === 1 ? "y" : "ies"}.`);
}

export async function stepRedTeam(ctx: RunContext) {
  const opps = await opportunitiesForJob(ctx);
  if (opps.length === 0) return;
  const register = await loadRegister(ctx);
  const valid = new Set(register.map((r) => r.id));
  const scores = await scoreMap(ctx, opps.map((o) => o.id));
  const out = await ctx.callAgent({
    agent: "Critical Review",
    step: "red_team",
    tier: "synthesis",
    schema: RedTeamSchema,
    schemaName: "red_team",
    system: SYSTEM.criticalReviewer,
    user: `${jobBrief(ctx, "")}\n\nReview EVERY opportunity below and try to disprove it.\n\n${opportunityDigest(opps, scores)}\n\n${renderRegister(register, { limit: 60 })}`,
    maxTokens: 10_000,
  });
  for (const r of out.reviews) {
    const o = opps[r.opportunity_index];
    if (!o) continue;
    await ctx.admin.from("mi_critical_reviews").insert({
      org_id: ctx.orgId,
      opportunity_id: o.id,
      job_id: ctx.job.id,
      verdict: r.verdict,
      summary: r.summary,
      challenges: toJson(r.challenges),
      alternative_explanations: toJson(r.alternative_explanations),
      weak_evidence: toJson(r.weak_evidence.map((w) => ({ ...w, evidence_id: w.evidence_id && valid.has(w.evidence_id) ? w.evidence_id : null }))),
      disconfirming_tests: r.disconfirming_tests,
    });
    await ctx.admin.from("mi_opportunities").update({ red_team_verdict: r.verdict }).eq("id", o.id);
    const current = new Map((scores.get(o.id) ?? []).map((s) => [s.key, s.ai]));
    for (const adj of r.score_adjustments) {
      if (!current.has(adj.key)) continue;
      const before = current.get(adj.key) ?? null;
      // Red team may only lower a score or mark it unknown.
      const lowers = adj.new_score === null ? before !== null : before !== null && adj.new_score < before;
      if (!lowers) continue;
      await ctx.admin
        .from("mi_opportunity_scores")
        .update({ ai_score: adj.new_score, rationale: `Red team: ${adj.reason}` })
        .eq("opportunity_id", o.id)
        .eq("criterion_key", adj.key);
    }
  }
  const missing = opps.filter((_, i) => !out.reviews.some((r) => r.opportunity_index === i));
  if (missing.length > 0) {
    ctx.state.warnings!.push(`${missing.length} opportunit${missing.length === 1 ? "y was" : "ies were"} not red-teamed.`);
  }
  await ctx.log("info", `Critical review completed for ${out.reviews.length} opportunit${out.reviews.length === 1 ? "y" : "ies"}.`);
}

export async function stepFinalise(ctx: RunContext) {
  const opps = await opportunitiesForJob(ctx);
  for (const o of opps) {
    const r = await rescoreOpportunity(ctx.admin, ctx.orgId, o.id, ctx.settings.scoring);
    await ctx.admin.from("mi_alerts").upsert(
      {
        org_id: ctx.orgId,
        opportunity_id: o.id,
        market_id: ctx.job.market_id,
        job_id: ctx.job.id,
        kind: "new_opportunity",
        severity: r.classification === "high_priority" ? "warning" : "info",
        title: `New opportunity: ${o.name}`,
        body: `${CLASSIFICATION_LABELS[r.classification as ScoreClassification]} — score ${r.after ?? "n/a"} (${r.coverage}% of criteria evidenced), evidence confidence ${r.evidenceConfidence}/100. Requires customer validation.`,
        dedupe_key: `new_opportunity:${o.id}`,
      },
      { onConflict: "org_id,dedupe_key", ignoreDuplicates: true },
    );
  }
  // Regulatory deadlines become alerts.
  const { data: regs } = await ctx.admin
    .from("mi_demand_signals")
    .select("id, title, event_date")
    .eq("job_id", ctx.job.id)
    .eq("demand_driver", "regulatory_change");
  for (const s of regs ?? []) {
    await ctx.admin.from("mi_alerts").upsert(
      {
        org_id: ctx.orgId,
        market_id: ctx.job.market_id,
        job_id: ctx.job.id,
        kind: "new_regulation",
        severity: "warning",
        title: `Regulatory development: ${s.title}`,
        body: s.event_date ? `Effective/deadline date: ${s.event_date}` : "No effective date stated in evidence.",
        dedupe_key: `regulation:${s.id}`,
      },
      { onConflict: "org_id,dedupe_key", ignoreDuplicates: true },
    );
  }
  if (ctx.job.market_id) {
    await ctx.admin.from("mi_markets").update({ last_researched_at: new Date().toISOString() }).eq("id", ctx.job.market_id);
  }
}

export async function stepExecutive(ctx: RunContext) {
  const opps = await opportunitiesForJob(ctx);
  const register = await loadRegister(ctx);
  const valid = new Set(register.map((r) => r.id));
  const scores = await scoreMap(ctx, opps.map((o) => o.id));
  const digest = opps.length > 0 ? opportunityDigest(opps, scores) : "No opportunities met the specificity and evidence requirements.";
  const verdicts = opps.map((o, i) => `index ${i}: score ${o.user_score ?? o.ai_score ?? "n/a"}, coverage ${o.score_coverage ?? 0}%, evidence confidence ${o.evidence_confidence ?? 0}, red team ${o.red_team_verdict ?? "n/a"}`).join("\n");
  const out = await ctx.callAgent({
    agent: "Executive Analyst",
    step: "executive",
    tier: "synthesis",
    schema: ExecutiveSchema,
    schemaName: "executive_summary",
    system: SYSTEM.executive,
    user: `${jobBrief(ctx, "")}\n\nWarnings: ${(ctx.state.warnings ?? []).join(" | ") || "none"}\n\nSupply: ${String(ctx.state.supplyClassification ?? "unknown")}\n\n${digest}\n\nScores and reviews:\n${verdicts}\n\n${renderRegister(register, { limit: 50 })}`,
    maxTokens: 6000,
  });
  const exec = {
    ...out,
    key_findings: out.key_findings.map((f) => {
      const ids = filterIds(f.evidence_ids, valid);
      return { ...f, evidence_ids: ids, basis: ids.length === 0 ? ("ai_inference" as const) : f.basis };
    }),
    next_actions: out.next_actions.map((a) => ({ ...a, opportunity_id: a.opportunity_index !== null ? opps[a.opportunity_index]?.id ?? null : null })),
  };
  const report = await buildOpportunityReport(ctx.admin, ctx.orgId, {
    jobId: ctx.job.id,
    marketId: ctx.job.market_id,
    opportunityIds: opps.map((o) => o.id),
    executive: exec,
    warnings: ctx.state.warnings ?? [],
    stats: ctx.state.stats ?? {},
    objective: ctx.job.objective,
  });
  ctx.state.reportId = report.id;
  ctx.state.executive = exec;
  await ctx.log("info", "Executive briefing and research report generated.");
}
