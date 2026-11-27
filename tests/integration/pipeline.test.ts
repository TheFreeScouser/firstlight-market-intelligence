import { describe, expect, it } from "vitest";
import { enqueueJob, cancelJob } from "@/lib/jobs/queue";
import { runWorkerTick } from "@/lib/jobs/worker";
import { admin, createOrg, useTestProviders } from "./helpers";

async function runUntilDone(jobId: string, maxTicks = 20) {
  for (let i = 0; i < maxTicks; i++) {
    const { data } = await admin().from("mi_research_jobs").select("status").eq("id", jobId).single();
    if (data && ["succeeded", "failed", "cancelled", "paused", "awaiting_approval"].includes(data.status)) return data.status;
    await runWorkerTick({ maxMs: 60_000, skipSchedules: true });
  }
  return "timeout";
}

describe("research pipeline (offline test providers, real database)", () => {
  it("runs a full market research job and stores traceable, verified evidence", async () => {
    const org = await createOrg();
    await useTestProviders(org.id);
    const { data: market } = await admin()
      .from("mi_markets")
      .insert({ org_id: org.id, name: "UK accountancy practices", geography: "United Kingdom" })
      .select("*")
      .single();

    const { job, needsApproval } = await enqueueJob(admin(), {
      orgId: org.id,
      marketId: market!.id,
      mode: "firstlight",
      depth: "quick",
      objective: "client document collection for small accountancy practices",
    });
    expect(needsApproval).toBe(false);
    expect(await runUntilDone(job.id)).toBe("succeeded");

    const { data: done } = await admin().from("mi_research_jobs").select("*").eq("id", job.id).single();
    expect(done!.progress).toBe(100);
    expect(Number(done!.actual_cost_gbp)).toBeGreaterThanOrEqual(0);

    // Evidence: every stored item has a verified verbatim quote that appears in its source.
    const { data: evidence } = await admin().from("mi_evidence").select("*, mi_research_sources(content_text)").eq("job_id", job.id);
    expect(evidence!.length).toBeGreaterThan(0);
    for (const e of evidence!) {
      expect(e.quote_verified).toBe(true);
      const text = (e.mi_research_sources as unknown as { content_text: string }).content_text;
      expect(text.replace(/\s+/g, " ")).toContain(e.extract!.replace(/\s+/g, " "));
      expect(e.claim).not.toMatch(/Fabricated/);
    }
    const { data: logs } = await admin().from("mi_job_logs").select("message").eq("job_id", job.id);
    expect(logs!.some((l) => /rejected [1-9]\d* unverifiable/.test(l.message))).toBe(true);

    // Signals: the one citing a non-existent evidence id was dropped.
    const { data: signals } = await admin().from("mi_demand_signals").select("title").eq("job_id", job.id);
    expect(signals!.some((s) => s.title.includes("Rising administrative workload"))).toBe(true);
    expect(signals!.some((s) => s.title.includes("fabricated evidence id"))).toBe(false);
    expect(signals!.some((s) => s.title.includes("compliance deadline"))).toBe(true);

    // Opportunities: the non-specific "AI" idea was rejected; the specific one stored.
    const { data: opps } = await admin().from("mi_opportunities").select("*").eq("job_id", job.id);
    expect(opps!.length).toBe(1);
    const opp = opps![0];
    expect(opp.name).toMatch(/Automated document collection/);
    expect(opp.validation_stage).toBe("researched");
    expect(opp.red_team_verdict).toBe("weakened");
    expect(opp.ease_score).toBe(7);
    expect(Number(opp.suggested_build_price_gbp)).toBe(6500);

    // Scores: ungrounded evidence-dependent criterion stays unknown; red team only lowers.
    const { data: scores } = await admin().from("mi_opportunity_scores").select("*").eq("opportunity_id", opp.id);
    const byKey = Object.fromEntries(scores!.map((s) => [s.criterion_key, s]));
    expect(byKey.willingness_to_pay.ai_score).toBeNull();
    expect(byKey.willingness_to_pay.rationale).toMatch(/Insufficient evidence/);
    expect(byKey.market_growth.ai_score).toBeNull();
    expect(Number(byKey.competitor_gap.ai_score)).toBe(5); // lowered by red team from 7
    expect(Number(byKey.customer_demand.ai_score)).toBe(8); // attempted raise to 10 ignored

    // Totals: computed over known criteria with coverage; classification gated by coverage.
    // Known: demand 8 (20), gap 5 (20), ease 7 (15), repeat 8 (10), recurring 7 (5) = 70% coverage
    expect(Number(opp.score_coverage)).toBe(70);
    expect(Number(opp.ai_score)).toBeCloseTo(((20 * 8 + 20 * 5 + 15 * 7 + 10 * 8 + 5 * 7) / 70) * 10, 1);
    expect(opp.classification).not.toMatch(/valid/);
    expect(Number(opp.evidence_confidence)).toBeGreaterThan(0);

    // Audit trail captured AI scoring and red-team change.
    const { data: history } = await admin().from("mi_score_history").select("*").eq("opportunity_id", opp.id);
    expect(history!.some((h) => h.criterion_key === "competitor_gap" && Number(h.old_value) === 7 && Number(h.new_value) === 5)).toBe(true);

    // Evidence links, competitor, supply assessment, PESTLE, critical review, report.
    const { count: linkCount } = await admin().from("mi_opportunity_evidence").select("*", { count: "exact", head: true }).eq("opportunity_id", opp.id);
    expect(linkCount).toBeGreaterThan(0);
    const { data: assessment } = await admin().from("mi_competitor_assessments").select("*").eq("job_id", job.id).single();
    expect(assessment!.caveats.join(" ")).toMatch(/discovered/);
    const { count: pestle } = await admin().from("mi_pestle_assessments").select("*", { count: "exact", head: true }).eq("job_id", job.id);
    expect(pestle).toBe(2);
    const { data: report } = await admin().from("mi_research_reports").select("*").eq("job_id", job.id).single();
    expect(report!.content_md).toContain("## Executive summary");
    expect(report!.content_md).toContain("## Evidence and citations");
    expect(report!.content_md).toMatch(/^1\. \[.+\]\(https?:\/\//m);

    // Agent runs and usage were recorded with tokens.
    const { data: runs } = await admin().from("mi_agent_runs").select("agent, status, input_tokens").eq("job_id", job.id);
    const agents = new Set(runs!.map((r) => r.agent));
    for (const a of ["Market Scout", "Evidence Extractor", "Demand Analyst", "Regulatory Intelligence", "Competition Analyst", "Opportunity Analyst", "Commercial Analyst", "Critical Review", "Executive Analyst"]) {
      expect(agents.has(a), a).toBe(true);
    }
    expect(runs!.every((r) => r.status === "succeeded" && r.input_tokens > 0)).toBe(true);

    // Alerts.
    const { data: alerts } = await admin().from("mi_alerts").select("kind").eq("job_id", job.id);
    expect(alerts!.map((a) => a.kind)).toEqual(expect.arrayContaining(["new_opportunity", "new_regulation"]));
  });

  it("reuses cached search results and evidence on a repeat job", async () => {
    const org = await createOrg();
    await useTestProviders(org.id);
    const input = { orgId: org.id, mode: "general" as const, depth: "quick" as const, objective: "repeatable objective for cache test" };
    const a = await enqueueJob(admin(), input);
    expect(await runUntilDone(a.job.id)).toBe("succeeded");
    const b = await enqueueJob(admin(), input);
    expect(await runUntilDone(b.job.id)).toBe("succeeded");
    const { data: usage } = await admin().from("mi_api_usage").select("cached").eq("job_id", b.job.id).eq("kind", "data_api");
    expect(usage!.some((u) => u.cached)).toBe(true);
    const { data: state } = await admin().from("mi_research_jobs").select("state").eq("id", b.job.id).single();
    expect((state!.state as { stats: { evidenceReused?: number } }).stats.evidenceReused).toBeGreaterThan(0);
  });

  it("requires approval above the threshold and pauses at the job budget", async () => {
    const org = await createOrg();
    await useTestProviders(org.id);
    await admin().from("mi_settings").update({ budgets: { dailyLimitGbp: 100, monthlyLimitGbp: 1000, perJobDefaultGbp: 1, approvalThresholdGbp: 0 } }).eq("org_id", org.id);
    const { job, needsApproval } = await enqueueJob(admin(), { orgId: org.id, mode: "general", depth: "deep", objective: "approval gate test", budgetGbp: 0.000001 });
    expect(needsApproval).toBe(true);
    expect(job.status).toBe("awaiting_approval");
    // Not claimable while awaiting approval.
    const tick = await runWorkerTick({ maxMs: 20_000, skipSchedules: true });
    expect(tick.processed.find((p) => p.jobId === job.id)).toBeUndefined();
    // Approve with a tiny budget → the first AI call is blocked and the job pauses honestly.
    await admin().from("mi_research_jobs").update({ status: "queued" }).eq("id", job.id);
    expect(await runUntilDone(job.id)).toBe("paused");
    const { data: runs } = await admin().from("mi_agent_runs").select("status").eq("job_id", job.id);
    expect(runs!.map((r) => r.status)).toContain("budget_blocked");
    const { data: j } = await admin().from("mi_research_jobs").select("error").eq("id", job.id).single();
    expect(j!.error).toMatch(/budget/i);
  });

  it("fails honestly when no sources are available", async () => {
    const org = await createOrg();
    await useTestProviders(org.id);
    await admin().from("mi_settings").update({ search: { provider: "none", useGovUk: false, useContractsFinder: false, useFindATender: false, useCompaniesHouse: false } }).eq("org_id", org.id);
    const { job } = await enqueueJob(admin(), { orgId: org.id, mode: "general", depth: "quick", objective: "no sources test" });
    expect(await runUntilDone(job.id)).toBe("failed");
    const { data } = await admin().from("mi_research_jobs").select("error").eq("id", job.id).single();
    expect(data!.error).toMatch(/No sources were found/);
    const { count } = await admin().from("mi_opportunities").select("*", { count: "exact", head: true }).eq("job_id", job.id);
    expect(count).toBe(0);
  });

  it("honours idempotency keys and cancellation", async () => {
    const org = await createOrg();
    await useTestProviders(org.id);
    const input = { orgId: org.id, mode: "general" as const, depth: "quick" as const, objective: "idempotency test", idempotencyKey: "same-key" };
    const a = await enqueueJob(admin(), input);
    const b = await enqueueJob(admin(), input);
    expect(b.job.id).toBe(a.job.id);
    expect(b.created).toBe(false);
    expect(await cancelJob(admin(), org.id, a.job.id)).toBe("cancelled");
    const { data } = await admin().from("mi_research_jobs").select("status").eq("id", a.job.id).single();
    expect(data!.status).toBe("cancelled");
  });
});
