/**
 * Durable job queue (brief §18): claim with SKIP LOCKED leases, progress
 * tracking, retry with exponential backoff, idempotency keys, cancellation,
 * execution logs and cost tracking. Jobs are never reported as run unless a
 * worker actually executed their steps.
 */
import { toJson } from "@/lib/json";
import type { AdminClient } from "@/lib/supabase/admin";
import type { Json } from "@/lib/supabase/database.types";
import { estimateResearchCostGbp, requiresApproval, type ResearchDepth } from "@/lib/domain/cost";
import { parseSettings, resolveModels, type OrgSettings } from "@/lib/settings";
import { redactSecrets } from "@/lib/security/untrusted";
import { BudgetExceededError, CancelledError, FatalStepError, createRunContext, type JobRow } from "@/lib/research/context";
import { progressFor, stepsFor } from "@/lib/research/pipeline";

export interface NewJobInput {
  orgId: string;
  kind?: "market_research" | "monitor" | "competitor_refresh" | "recalculate" | "briefing" | "productisation_review" | "staleness_check";
  marketId?: string | null;
  scheduleId?: string | null;
  mode: "firstlight" | "general" | "custom";
  depth: ResearchDepth;
  objective: string;
  filters?: Record<string, unknown>;
  budgetGbp?: number | null;
  idempotencyKey?: string | null;
  createdBy?: string | null;
}

const AI_STEP_COUNTS: Record<string, number> = { market_research: 1, monitor: 0.55, competitor_refresh: 0.45, briefing: 0.08, productisation_review: 0.06, recalculate: 0, staleness_check: 0 };

export async function loadOrgSettings(admin: AdminClient, orgId: string): Promise<OrgSettings> {
  const { data } = await admin.from("mi_settings").select("*").eq("org_id", orgId).maybeSingle();
  return parseSettings(data as never);
}

export function estimateJobCost(kind: string, depth: ResearchDepth, settings: OrgSettings) {
  const full = estimateResearchCostGbp(depth, resolveModels(settings.ai), settings.ai.priceOverrides).totalGbp;
  return Math.round(full * (AI_STEP_COUNTS[kind] ?? 1) * 10000) / 10000;
}

export async function enqueueJob(admin: AdminClient, input: NewJobInput) {
  const settings = await loadOrgSettings(admin, input.orgId);
  const kind = input.kind ?? "market_research";
  const estimate = estimateJobCost(kind, input.depth, settings);
  const budget = input.budgetGbp ?? Math.max(settings.budgets.perJobDefaultGbp, Math.ceil(estimate * 1.5 * 100) / 100);
  const needsApproval = requiresApproval(estimate, settings.budgets) || estimate > budget;

  if (input.idempotencyKey) {
    const { data: existing } = await admin
      .from("mi_research_jobs")
      .select("*")
      .eq("org_id", input.orgId)
      .eq("idempotency_key", input.idempotencyKey)
      .maybeSingle();
    if (existing) return { job: existing, created: false, estimate, needsApproval: existing.status === "awaiting_approval" };
  }

  const { data, error } = await admin
    .from("mi_research_jobs")
    .insert({
      org_id: input.orgId,
      kind,
      market_id: input.marketId ?? null,
      schedule_id: input.scheduleId ?? null,
      mode: input.mode,
      depth: input.depth,
      objective: input.objective,
      filters: toJson(input.filters ?? {}),
      status: needsApproval ? "awaiting_approval" : "queued",
      budget_gbp: budget,
      estimated_cost_gbp: estimate,
      idempotency_key: input.idempotencyKey ?? null,
      created_by: input.createdBy ?? null,
      current_step: needsApproval ? "Awaiting approval" : "Queued",
    })
    .select("*")
    .single();
  if (error) {
    // Unique violation on idempotency key under a race: return the winner.
    if (error.code === "23505" && input.idempotencyKey) {
      const { data: existing } = await admin.from("mi_research_jobs").select("*").eq("org_id", input.orgId).eq("idempotency_key", input.idempotencyKey).single();
      if (existing) return { job: existing, created: false, estimate, needsApproval: existing.status === "awaiting_approval" };
    }
    throw new Error(`Could not create job: ${error.message}`);
  }
  await admin.from("mi_job_logs").insert({
    org_id: input.orgId,
    job_id: data.id,
    level: "info",
    message: needsApproval
      ? `Job created. Estimated cost £${estimate.toFixed(2)} exceeds the approval threshold (£${settings.budgets.approvalThresholdGbp.toFixed(2)}) or job budget; awaiting manual approval.`
      : `Job queued. Estimated cost £${estimate.toFixed(2)}; budget £${budget.toFixed(2)}.`,
  });
  return { job: data, created: true, estimate, needsApproval };
}

export async function claimJobs(admin: AdminClient, workerId: string, limit = 1, leaseSeconds = 120): Promise<JobRow[]> {
  const { data, error } = await admin.rpc("mi_claim_jobs", { p_worker: workerId, p_limit: limit, p_lease_seconds: leaseSeconds });
  if (error) throw new Error(`Claim failed: ${error.message}`);
  return (data ?? []) as JobRow[];
}

async function jobFlags(admin: AdminClient, id: string) {
  const { data } = await admin.from("mi_research_jobs").select("cancel_requested, status").eq("id", id).single();
  return data;
}

export type ProcessOutcome = "succeeded" | "yielded" | "failed" | "retrying" | "paused" | "cancelled";

/**
 * Process a claimed job until it completes, fails, or the deadline passes
 * (then it yields and is re-queued to continue on the next tick).
 */
export async function processJob(admin: AdminClient, job: JobRow, workerId: string, deadline: number): Promise<ProcessOutcome> {
  const settings = await loadOrgSettings(admin, job.org_id);
  const ctx = createRunContext(admin, job, settings);
  const steps = stepsFor(job.kind);
  const update = (patch: Record<string, unknown>) => admin.from("mi_research_jobs").update(patch as never).eq("id", job.id);

  try {
    for (const step of steps) {
      if (ctx.state.completed.includes(step.name)) continue;
      const flags = await jobFlags(admin, job.id);
      if (flags?.cancel_requested) throw new CancelledError();
      if (Date.now() > deadline) {
        await ctx.saveState();
        await update({ status: "queued", locked_by: null, locked_until: null, run_after: new Date().toISOString() });
        await ctx.log("info", `Worker time slice ended; job will resume at "${step.label}".`);
        return "yielded";
      }
      job.current_step = step.label;
      await update({ current_step: step.label });
      await ctx.log("info", `Starting: ${step.label} (${step.agent}).`);
      const result = await step.run(ctx, deadline);
      if (result === "yield") {
        await ctx.saveState();
        await update({ status: "queued", locked_by: null, locked_until: null, run_after: new Date().toISOString() });
        await ctx.log("info", `Step "${step.label}" paused at time limit; will resume.`);
        return "yielded";
      }
      ctx.state.completed.push(step.name);
      await ctx.saveState();
      await update({ progress: progressFor(job.kind, ctx.state.completed), attempts: 0 });
      await admin.rpc("mi_heartbeat_job", { p_job: job.id, p_worker: workerId, p_lease_seconds: 180 });
    }
    await update({
      status: "succeeded",
      progress: 100,
      current_step: "Completed",
      finished_at: new Date().toISOString(),
      locked_by: null,
      locked_until: null,
      error: (ctx.state.warnings ?? []).length ? `Completed with warnings: ${(ctx.state.warnings ?? []).join(" | ").slice(0, 1500)}` : null,
    });
    await ctx.log("info", "Job completed.");
    return "succeeded";
  } catch (err) {
    await ctx.saveState().catch(() => undefined);
    const message = redactSecrets(err instanceof Error ? err.message : String(err)).slice(0, 2000);
    if (err instanceof CancelledError) {
      await update({ status: "cancelled", current_step: "Cancelled", finished_at: new Date().toISOString(), locked_by: null, locked_until: null });
      await ctx.log("warn", "Job cancelled before completion. Partial results already saved are kept.");
      return "cancelled";
    }
    if (err instanceof BudgetExceededError) {
      await update({ status: "paused", current_step: "Paused: budget limit", error: message, locked_by: null, locked_until: null });
      await ctx.log("warn", `Paused: ${message}`);
      await admin.from("mi_alerts").upsert(
        { org_id: job.org_id, job_id: job.id, kind: "budget", severity: "warning", title: "Research job paused at budget limit", body: message, dedupe_key: `budget:${job.id}` },
        { onConflict: "org_id,dedupe_key", ignoreDuplicates: true },
      );
      return "paused";
    }
    const attempts = (job.attempts ?? 0) + 1;
    const fatal = err instanceof FatalStepError;
    if (!fatal && attempts < job.max_attempts) {
      const backoffMs = Math.min(30 * 60_000, 60_000 * 2 ** (attempts - 1));
      await update({ status: "queued", attempts, error: message, locked_by: null, locked_until: null, run_after: new Date(Date.now() + backoffMs).toISOString() });
      await ctx.log("error", `Step failed (attempt ${attempts}/${job.max_attempts}); retrying in ${Math.round(backoffMs / 1000)}s: ${message}`);
      return "retrying";
    }
    await update({ status: "failed", attempts, error: message, current_step: "Failed", finished_at: new Date().toISOString(), locked_by: null, locked_until: null });
    await ctx.log("error", `Job failed: ${message}`);
    await admin.from("mi_alerts").upsert(
      { org_id: job.org_id, job_id: job.id, kind: "job", severity: "warning", title: "Research job failed", body: message, dedupe_key: `job-failed:${job.id}` },
      { onConflict: "org_id,dedupe_key", ignoreDuplicates: true },
    );
    return "failed";
  }
}

export async function approveJob(admin: AdminClient, orgId: string, jobId: string, userId: string, budgetGbp?: number) {
  const patch: Record<string, unknown> = { status: "queued", approved_by: userId, approved_at: new Date().toISOString(), current_step: "Queued", run_after: new Date().toISOString() };
  if (budgetGbp !== undefined) patch.budget_gbp = budgetGbp;
  const { data } = await admin.from("mi_research_jobs").update(patch as never).eq("id", jobId).eq("org_id", orgId).in("status", ["awaiting_approval", "paused"]).select("id").maybeSingle();
  if (data) await admin.from("mi_job_logs").insert({ org_id: orgId, job_id: jobId, level: "info", message: `Approved to run${budgetGbp !== undefined ? ` with budget £${budgetGbp.toFixed(2)}` : ""}.` });
  return Boolean(data);
}

export async function cancelJob(admin: AdminClient, orgId: string, jobId: string) {
  // Queued/awaiting jobs are cancelled immediately; running jobs stop at the next step boundary.
  const { data: immediate } = await admin
    .from("mi_research_jobs")
    .update({ status: "cancelled", cancel_requested: true, current_step: "Cancelled", finished_at: new Date().toISOString() })
    .eq("id", jobId)
    .eq("org_id", orgId)
    .in("status", ["queued", "awaiting_approval", "paused"])
    .select("id")
    .maybeSingle();
  if (immediate) return "cancelled";
  const { data: running } = await admin.from("mi_research_jobs").update({ cancel_requested: true }).eq("id", jobId).eq("org_id", orgId).eq("status", "running").select("id").maybeSingle();
  return running ? "cancelling" : "not_cancellable";
}

export async function retryJob(admin: AdminClient, orgId: string, jobId: string) {
  const { data } = await admin
    .from("mi_research_jobs")
    .update({ status: "queued", attempts: 0, error: null, cancel_requested: false, run_after: new Date().toISOString(), finished_at: null, current_step: "Queued (retry)" })
    .eq("id", jobId)
    .eq("org_id", orgId)
    .in("status", ["failed", "cancelled", "paused"])
    .select("id")
    .maybeSingle();
  return Boolean(data);
}
