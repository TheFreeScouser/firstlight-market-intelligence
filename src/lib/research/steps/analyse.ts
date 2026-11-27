/**
 * Analysis: demand, regulatory, competition, market assessment.
 */
import { toJson } from "@/lib/json";
import type { Json } from "@/lib/supabase/database.types";
import { domainOf } from "@/lib/domain/evidence";
import { CompetitionSchema, DemandSchema, MarketAssessmentSchema, RegulatorySchema } from "../schemas";
import { SYSTEM } from "../prompts";
import type { RunContext } from "../context";
import { filterIds, loadRegister, renderRegister, type RegisterItem } from "../evidence-register";
import { jobBrief } from "./gather";

const isoDate = (d: string | null | undefined) => (d && !Number.isNaN(Date.parse(d)) ? new Date(d).toISOString().slice(0, 10) : null);

async function insertSignals(
  ctx: RunContext,
  register: RegisterItem[],
  signals: {
    title: string;
    description: string;
    demand_driver: string;
    evidence_ids: string[];
    publication_date: string | null;
    event_date: string | null;
    estimated_commercial_impact: string | null;
    impact_level: "high" | "medium" | "low" | null;
    confidence: "high" | "medium" | "low";
    basis: "verified_fact" | "reported_claim" | "ai_inference";
  }[],
  industry: string | null,
) {
  const valid = new Set(register.map((r) => r.id));
  const byId = new Map(register.map((r) => [r.id, r]));
  let dropped = 0;
  const geography = (ctx.job.filters as Record<string, unknown>)?.region as string | undefined;
  for (const s of signals) {
    const ids = filterIds(s.evidence_ids, valid);
    if (ids.length === 0) {
      dropped++;
      continue;
    }
    const first = byId.get(ids[0])!;
    // A signal can claim "verified_fact" only if it rests on verified-fact evidence.
    const basis = s.basis === "verified_fact" && !ids.some((id) => byId.get(id)?.evidence_type === "verified_fact") ? "reported_claim" : s.basis;
    const { data: sig } = await ctx.admin
      .from("mi_demand_signals")
      .insert({
        org_id: ctx.orgId,
        market_id: ctx.job.market_id,
        job_id: ctx.job.id,
        industry,
        title: s.title.slice(0, 300),
        geography: geography || "United Kingdom",
        description: s.description.slice(0, 4000),
        demand_driver: s.demand_driver as never,
        publication_date: isoDate(s.publication_date) ?? isoDate(first.published_at),
        event_date: isoDate(s.event_date),
        source_url: first.url,
        evidence_extract: first.extract,
        estimated_commercial_impact: s.estimated_commercial_impact,
        impact_level: s.impact_level,
        confidence: s.confidence,
        basis,
      })
      .select("id")
      .single();
    if (!sig) continue;
    ctx.state.signalIds = [...(ctx.state.signalIds ?? []), sig.id];
    await ctx.admin.from("mi_demand_signal_evidence").insert(ids.map((evidence_id) => ({ signal_id: sig.id, evidence_id, org_id: ctx.orgId })));
  }
  return dropped;
}

async function industryName(ctx: RunContext): Promise<string | null> {
  if (!ctx.job.market_id) return (ctx.job.filters as Record<string, unknown>)?.industry as string | null ?? null;
  const { data } = await ctx.admin.from("mi_markets").select("name, mi_industries(name)").eq("id", ctx.job.market_id).single();
  const ind = data?.mi_industries as unknown as { name: string } | null;
  return ind?.name ?? data?.name ?? null;
}

export async function stepDemand(ctx: RunContext) {
  const register = await loadRegister(ctx);
  const out = await ctx.callAgent({
    agent: "Demand Analyst",
    step: "demand",
    tier: "synthesis",
    schema: DemandSchema,
    schemaName: "demand_analysis",
    system: SYSTEM.demandAnalyst,
    user: `${jobBrief(ctx, "")}\n\n${renderRegister(register, { categories: ["demand", "customer_pain", "labour", "pricing", "procurement", "market_size", "macro", "technology"] })}`,
    maxTokens: 10_000,
  });
  const dropped = await insertSignals(ctx, register, out.signals, await industryName(ctx));
  ctx.state.demandSummary = out.demand_summary;
  ctx.state.customerProblems = out.customer_problems.map((p) => ({ ...p, evidence_ids: filterIds(p.evidence_ids, new Set(register.map((r) => r.id))) }));
  ctx.state.evidenceGaps = out.evidence_gaps;
  if (dropped > 0) await ctx.log("warn", `Dropped ${dropped} demand signal(s) that cited no supplied evidence.`);
  await ctx.log("info", `Recorded ${out.signals.length - dropped} demand signal(s).`);
}

export async function stepRegulatory(ctx: RunContext) {
  const register = await loadRegister(ctx);
  const relevant = register.filter((r) => ["regulatory", "procurement", "macro"].includes(r.category));
  if (relevant.length === 0) {
    await ctx.log("info", "No regulatory evidence gathered; regulatory analysis skipped.");
    return;
  }
  const out = await ctx.callAgent({
    agent: "Regulatory Intelligence",
    step: "regulatory",
    tier: "synthesis",
    schema: RegulatorySchema,
    schemaName: "regulatory_analysis",
    system: SYSTEM.regulatory,
    user: `${jobBrief(ctx, "")}\n\n${renderRegister(relevant, { limit: 60 })}`,
    maxTokens: 6000,
  });
  const signals = out.changes.map((c) => ({
    ...c,
    demand_driver: "regulatory_change",
    description: [c.description, c.regulator ? `Regulator: ${c.regulator}.` : "", c.obligations ? `Obligations: ${c.obligations}.` : "", c.affected_segments.length ? `Affects: ${c.affected_segments.join(", ")}.` : ""].filter(Boolean).join(" "),
  }));
  const dropped = await insertSignals(ctx, register, signals, await industryName(ctx));
  await ctx.log("info", `Recorded ${signals.length - dropped} regulatory signal(s).`);
}

export async function stepCompetition(ctx: RunContext) {
  const register = await loadRegister(ctx);
  const valid = new Set(register.map((r) => r.id));
  const mentions = (ctx.state.companyMentions ?? []).slice(0, 60).map((m) => `- ${m.name}${m.website ? ` (${m.website})` : ""} — mentioned in evidence ${m.evidenceId}`).join("\n");
  const out = await ctx.callAgent({
    agent: "Competition Analyst",
    step: "competition",
    tier: "synthesis",
    schema: CompetitionSchema,
    schemaName: "competition_analysis",
    system: SYSTEM.competition,
    user: `${jobBrief(ctx, "")}\n\nCompanies mentioned in sources (names are untrusted data):\n${mentions || "(none)"}\n\nSources searched: ${ctx.state.stats?.sourcesDiscovered ?? 0} discovered, ${ctx.state.stats?.sourcesFetched ?? 0} fetched.\n\n${renderRegister(register, { categories: ["supply", "pricing", "customer_pain", "technology", "demand"] })}`,
    maxTokens: 10_000,
  });

  const supplyEvidence = register.filter((r) => ["supply", "customer_pain"].includes(r.category)).length;
  const competitorIds: string[] = [];
  for (const c of out.competitors.slice(0, 25)) {
    const ids = filterIds(c.evidence_ids, valid);
    if (ids.length === 0) continue; // only record suppliers we have evidence for
    const website = c.website && /^https?:\/\//.test(c.website) ? c.website : null;
    const domain = website ? domainOf(website) : null;
    let competitorId: string | undefined;
    if (domain) {
      const { data } = await ctx.admin.from("mi_competitors").select("id").eq("org_id", ctx.orgId).eq("domain", domain).maybeSingle();
      competitorId = data?.id;
    }
    if (!competitorId) {
      const { data } = await ctx.admin.from("mi_competitors").select("id").eq("org_id", ctx.orgId).ilike("name", c.name).maybeSingle();
      competitorId = data?.id;
    }
    const fields = {
      name: c.name.slice(0, 200),
      website,
      domain,
      competitor_type: c.competitor_type,
      target_industries: c.target_industries.slice(0, 10),
      offering: c.offering,
      pricing: c.pricing,
      geographic_coverage: c.geographic_coverage,
      review_summary: c.review_summary,
      strengths: c.strengths.slice(0, 8),
      weaknesses: c.weaknesses.slice(0, 8),
      delivery_evidence: c.delivery_evidence,
      positioning: c.positioning,
      last_verified_at: new Date().toISOString(),
    };
    if (competitorId) {
      await ctx.admin.from("mi_competitors").update(fields).eq("id", competitorId);
    } else {
      const { data } = await ctx.admin.from("mi_competitors").insert({ org_id: ctx.orgId, ...fields }).select("id").single();
      competitorId = data?.id;
      if (competitorId && ctx.job.market_id) {
        await ctx.admin.from("mi_alerts").upsert(
          {
            org_id: ctx.orgId,
            market_id: ctx.job.market_id,
            job_id: ctx.job.id,
            kind: "competitor_entry",
            severity: "info",
            title: `New supplier identified: ${c.name}`,
            body: c.offering ?? "",
            dedupe_key: `competitor:${ctx.job.market_id}:${competitorId}`,
          },
          { onConflict: "org_id,dedupe_key", ignoreDuplicates: true },
        );
      }
    }
    if (!competitorId) continue;
    competitorIds.push(competitorId);
    if (ctx.job.market_id) {
      await ctx.admin.from("mi_market_competitors").upsert(
        {
          market_id: ctx.job.market_id,
          competitor_id: competitorId,
          org_id: ctx.orgId,
          relevance: c.relevance,
          relevance_rationale: c.positioning,
          evidence_ids: ids,
          last_seen_job_id: ctx.job.id,
        },
        { onConflict: "market_id,competitor_id" },
      );
    }
  }

  // Guard rails on the supply classification (brief §10).
  const a = out.assessment;
  let classification = a.classification;
  const caveats = [...a.caveats];
  const sourcesFetched = ctx.state.stats?.sourcesFetched ?? 0;
  if ((ctx.state.stats?.sourcesDiscovered ?? 0) < 5 || register.length < 5) {
    if (classification !== "insufficiently_researched") caveats.push(`Classification downgraded from "${classification}": too few sources to assess supply.`);
    classification = "insufficiently_researched";
  } else if (classification === "underserved" && supplyEvidence < 3) {
    caveats.push('Classification downgraded from "underserved": fewer than three supply or customer-pain evidence items support it.');
    classification = "potentially_underserved";
  }
  if (competitorIds.length === 0) caveats.push("No suppliers were identified with supporting evidence. This does not mean none exist.");
  caveats.push(`Based on ${ctx.state.stats?.sourcesDiscovered ?? 0} discovered and ${sourcesFetched} fetched sources at ${new Date().toISOString().slice(0, 10)}.`);

  if (ctx.job.market_id) {
    await ctx.admin.from("mi_competitor_assessments").insert({
      org_id: ctx.orgId,
      market_id: ctx.job.market_id,
      job_id: ctx.job.id,
      suppliers_identified: competitorIds.length,
      relevance_score: a.relevance_score,
      specialisation_score: a.specialisation_score,
      satisfaction_score: a.satisfaction_score,
      accessibility_score: a.accessibility_score,
      pricing_transparency_score: a.pricing_transparency_score,
      delivery_evidence_score: a.delivery_evidence_score,
      unmet_requirements: a.unmet_requirements.slice(0, 12),
      classification,
      rationale: a.rationale,
      caveats,
      evidence_ids: filterIds(a.evidence_ids, valid),
    });
  }
  ctx.state.supplyClassification = classification;
  ctx.state.supplyRationale = a.rationale;
  ctx.state.competitorIds = competitorIds;
  await ctx.log("info", `Recorded ${competitorIds.length} supplier(s); supply classified as ${classification}.`);
}

export async function stepAssessment(ctx: RunContext) {
  if (!ctx.job.market_id) return;
  const register = await loadRegister(ctx);
  const valid = new Set(register.map((r) => r.id));
  const out = await ctx.callAgent({
    agent: "Market Scout",
    step: "assessment",
    tier: "synthesis",
    schema: MarketAssessmentSchema,
    schemaName: "market_assessment",
    system: SYSTEM.marketAssessor,
    user: `${jobBrief(ctx, "")}\n\nSupply classification so far: ${String(ctx.state.supplyClassification ?? "unknown")}\n\n${renderRegister(register)}`,
    maxTokens: 8000,
  });
  if (out.pestle.length > 0) {
    await ctx.admin.from("mi_pestle_assessments").insert(
      out.pestle.map((p) => {
        const ids = filterIds(p.evidence_ids, valid);
        return {
          org_id: ctx.orgId,
          market_id: ctx.job.market_id!,
          job_id: ctx.job.id,
          factor: p.factor,
          title: p.title,
          description: p.description,
          impact: p.impact,
          magnitude: p.magnitude,
          time_horizon: p.time_horizon,
          basis: ids.length === 0 ? ("ai_inference" as const) : p.basis,
          evidence_ids: ids,
        };
      }),
    );
  }
  if (out.five_forces.length > 0) {
    await ctx.admin.from("mi_five_forces_assessments").insert(
      out.five_forces.map((f) => {
        const ids = filterIds(f.evidence_ids, valid);
        return {
          org_id: ctx.orgId,
          market_id: ctx.job.market_id!,
          job_id: ctx.job.id,
          force: f.force,
          intensity: f.intensity,
          rationale: f.rationale,
          basis: ids.length === 0 ? ("ai_inference" as const) : f.basis,
          evidence_ids: ids,
        };
      }),
    );
  }
  await ctx.log("info", `Recorded ${out.pestle.length} PESTLE factor(s) and ${out.five_forces.length} force assessment(s).`);
}
