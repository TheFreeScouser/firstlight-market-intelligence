/**
 * Non-research jobs: watchlist alerts, recalculation, briefings, staleness,
 * productisation review.
 */
import { toJson } from "@/lib/json";
import type { Json } from "@/lib/supabase/database.types";
import { isMaterialChange, rescoreOpportunity } from "@/lib/opportunities/rescore";
import { buildBriefing } from "@/lib/reports/build";
import type { BlueprintComponent } from "@/lib/domain/product";
import { ExecutiveSchema, ProductisationSchema } from "../schemas";
import { SYSTEM } from "../prompts";
import { FatalStepError, type RunContext } from "../context";
import { loadRegister } from "../evidence-register";

/** Raise alerts when new evidence matches active watchlists. */
export async function stepWatchAlerts(ctx: RunContext) {
  const { data: lists } = await ctx.admin.from("mi_watchlists").select("*").eq("org_id", ctx.orgId).eq("active", true);
  if (!lists?.length) return;
  const register = await loadRegister(ctx);
  for (const w of lists) {
    const kws = w.keywords.map((k) => k.toLowerCase()).filter(Boolean);
    const matches = register.filter((e) => {
      const hay = `${e.claim} ${e.extract ?? ""}`.toLowerCase();
      return (w.market_id && w.market_id === ctx.job.market_id) || kws.some((k) => hay.includes(k));
    });
    if (matches.length === 0) continue;
    const regulatory = matches.filter((m) => m.category === "regulatory");
    const kind = w.kind === "regulation" || regulatory.length > 0 ? "new_regulation" : "new_demand_evidence";
    await ctx.admin.from("mi_alerts").upsert(
      {
        org_id: ctx.orgId,
        watchlist_id: w.id,
        market_id: w.market_id,
        job_id: ctx.job.id,
        kind,
        severity: kind === "new_regulation" ? "warning" : "info",
        title: `${matches.length} new evidence item(s) for watchlist "${w.name}"`,
        body: matches.slice(0, 3).map((m) => `• ${m.claim}`).join("\n"),
        data: toJson({ evidence_ids: matches.map((m) => m.id).slice(0, 50) }),
        dedupe_key: `watch:${w.id}:${ctx.job.id}`,
      },
      { onConflict: "org_id,dedupe_key", ignoreDuplicates: true },
    );
  }
}

/** Recompute every active opportunity; alert on material changes. */
export async function stepRecalculate(ctx: RunContext) {
  const { data: opps } = await ctx.admin.from("mi_opportunities").select("id, name").eq("org_id", ctx.orgId).eq("archived", false);
  let changed = 0;
  for (const o of opps ?? []) {
    const r = await rescoreOpportunity(ctx.admin, ctx.orgId, o.id, ctx.settings.scoring);
    if (isMaterialChange(r.before, r.after, ctx.settings.scoring.scoreChangeAlertThreshold)) {
      changed++;
      await ctx.admin.from("mi_alerts").upsert(
        {
          org_id: ctx.orgId,
          opportunity_id: o.id,
          job_id: ctx.job.id,
          kind: "score_change",
          severity: "warning",
          title: `Score changed for ${o.name}`,
          body: `From ${r.before ?? "n/a"} to ${r.after ?? "n/a"}.`,
          dedupe_key: `score:${o.id}:${ctx.job.id}`,
        },
        { onConflict: "org_id,dedupe_key", ignoreDuplicates: true },
      );
    }
  }
  await ctx.log("info", `Recalculated ${opps?.length ?? 0} opportunities; ${changed} changed materially.`);
}

/** Weekly briefing: compiled from data, with an AI executive summary when budget allows. */
export async function stepBriefing(ctx: RunContext) {
  const { data: opps } = await ctx.admin
    .from("mi_opportunities")
    .select("name, ai_score, user_score, score_coverage, evidence_confidence, classification, validation_stage, red_team_verdict")
    .eq("org_id", ctx.orgId)
    .eq("archived", false)
    .order("ai_score", { ascending: false, nullsFirst: false })
    .limit(15);
  const since = new Date(Date.now() - 7 * 86_400_000).toISOString();
  const { data: signals } = await ctx.admin.from("mi_demand_signals").select("title, demand_driver, basis, event_date").eq("org_id", ctx.orgId).gte("research_timestamp", since).limit(40);
  let executive;
  if ((opps?.length ?? 0) > 0 || (signals?.length ?? 0) > 0) {
    executive = await ctx.callAgent({
      agent: "Executive Analyst",
      step: "briefing",
      tier: "synthesis",
      schema: ExecutiveSchema,
      schemaName: "executive_summary",
      system: SYSTEM.executive,
      user: `Write the weekly FirstLight Market Intelligence briefing. Base it only on the records below; these are stored research outputs (scores are estimates).\n\nOpportunities:\n${JSON.stringify(opps ?? [])}\n\nNew signals this week:\n${JSON.stringify(signals ?? [])}\n\nCite no evidence IDs (none are supplied); mark findings as ai_inference unless they restate a recorded signal.`,
      maxTokens: 5000,
    });
  }
  const report = await buildBriefing(ctx.admin, ctx.orgId, { type: "weekly_briefing", executive });
  ctx.state.reportId = report.id;
}

/** Flag intelligence older than watchlist thresholds. */
export async function stepStaleness(ctx: RunContext) {
  const { data: lists } = await ctx.admin.from("mi_watchlists").select("*").eq("org_id", ctx.orgId).eq("active", true);
  const defaultDays = 30;
  const { data: markets } = await ctx.admin.from("mi_markets").select("id, name, last_researched_at").eq("org_id", ctx.orgId).eq("archived", false);
  for (const m of markets ?? []) {
    const w = (lists ?? []).find((l) => l.market_id === m.id);
    const days = w?.stale_after_days ?? defaultDays;
    const last = m.last_researched_at ? new Date(m.last_researched_at).getTime() : 0;
    if (Date.now() - last > days * 86_400_000) {
      const period = new Date().toISOString().slice(0, 7);
      await ctx.admin.from("mi_alerts").upsert(
        {
          org_id: ctx.orgId,
          market_id: m.id,
          watchlist_id: w?.id ?? null,
          kind: "stale_intelligence",
          severity: "info",
          title: `Intelligence on "${m.name}" is ${m.last_researched_at ? `older than ${days} days` : "not yet researched"}`,
          body: m.last_researched_at ? `Last researched ${m.last_researched_at.slice(0, 10)}.` : "",
          dedupe_key: `stale:${m.id}:${period}`,
        },
        { onConflict: "org_id,dedupe_key", ignoreDuplicates: true },
      );
    }
  }
  const { data: competitors } = await ctx.admin.from("mi_competitors").select("id, name, last_verified_at").eq("org_id", ctx.orgId);
  for (const c of competitors ?? []) {
    if (c.last_verified_at && Date.now() - new Date(c.last_verified_at).getTime() > 90 * 86_400_000) {
      await ctx.admin.from("mi_alerts").upsert(
        { org_id: ctx.orgId, kind: "stale_intelligence", severity: "info", title: `Competitor "${c.name}" not verified in 90 days`, body: "", dedupe_key: `stale-competitor:${c.id}:${new Date().toISOString().slice(0, 7)}` },
        { onConflict: "org_id,dedupe_key", ignoreDuplicates: true },
      );
    }
  }
}

/** Productisation Agent review of a blueprint. Customer data is never included. */
export async function stepProductisationReview(ctx: RunContext) {
  const blueprintId = (ctx.job.filters as Record<string, unknown>)?.blueprint_id as string | undefined;
  if (!blueprintId) throw new FatalStepError("No blueprint specified.");
  const { data: b } = await ctx.admin.from("mi_product_blueprints").select("*").eq("id", blueprintId).eq("org_id", ctx.orgId).single();
  if (!b) throw new FatalStepError("Blueprint not found.");
  const review = await ctx.callAgent({
    agent: "Productisation Agent",
    step: "productisation",
    tier: "synthesis",
    schema: ProductisationSchema,
    schemaName: "productisation_review",
    system: SYSTEM.productisation,
    user: `Business context (hypotheses): ${ctx.settings.commercial.businessContext}\nTarget: ~${ctx.settings.commercial.standardisationTargetPct}% standardised delivery.\n\nBlueprint:\n${JSON.stringify({
      name: b.name,
      target_customer: b.target_customer,
      problem: b.problem,
      value_proposition: b.value_proposition,
      standard_scope: b.standard_scope,
      deliverables: b.deliverables,
      technology: b.technology,
      integrations: b.integrations,
      deployment_process: b.deployment_process,
      components: b.components as unknown as BlueprintComponent[],
      build_price_gbp: b.build_price_gbp,
      monthly_retainer_gbp: b.monthly_retainer_gbp,
      support_requirements: b.support_requirements,
      data_protection: b.data_protection,
      limitations: b.limitations,
    })}`,
    maxTokens: 6000,
  });
  await ctx.admin.from("mi_product_blueprints").update({ productisation_review: toJson({ ...review, reviewed_at: new Date().toISOString(), job_id: ctx.job.id }) }).eq("id", b.id);
}
