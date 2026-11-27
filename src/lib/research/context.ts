import { toJson } from "@/lib/json";
import type { z } from "zod";
import type { AdminClient } from "@/lib/supabase/admin";
import type { Database } from "@/lib/supabase/database.types";
import type { OrgSettings } from "@/lib/settings";
import { resolveModels } from "@/lib/settings";
import { getAiProvider } from "@/lib/ai/registry";
import { AiError, type Effort } from "@/lib/ai/types";
import { checkBudget, estimateTokens, tokenCostGbp, type BudgetLimits } from "@/lib/domain/cost";
import { redactSecrets, UNTRUSTED_CONTENT_POLICY } from "@/lib/security/untrusted";

export type JobRow = Database["public"]["Tables"]["mi_research_jobs"]["Row"];

/** Error that stops the job without retry (configuration, refusal, invalid request). */
export class FatalStepError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FatalStepError";
  }
}

/** Budget exhausted: the job is paused so the user can raise the budget and resume. */
export class BudgetExceededError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BudgetExceededError";
  }
}

export class CancelledError extends Error {
  constructor() {
    super("Job cancelled by user");
    this.name = "CancelledError";
  }
}

export interface RunContext {
  admin: AdminClient;
  job: JobRow;
  orgId: string;
  settings: OrgSettings;
  state: JobState;
  log: (level: "debug" | "info" | "warn" | "error", message: string, data?: Record<string, unknown>) => Promise<void>;
  callAgent: <S extends z.ZodType>(args: AgentCall<S>) => Promise<z.infer<S>>;
  recordUsage: (u: UsageRecord) => Promise<void>;
  saveState: () => Promise<void>;
}

export interface JobState {
  completed: string[];
  plan?: unknown;
  sourceIds?: string[];
  fetchCursor?: number;
  extractCursor?: number;
  evidenceIds?: string[];
  companyMentions?: { name: string; website: string | null; evidenceId: string }[];
  signalIds?: string[];
  opportunityIds?: string[];
  reportId?: string;
  warnings?: string[];
  stats?: Record<string, number>;
  [key: string]: unknown;
}

export interface AgentCall<S extends z.ZodType> {
  agent: string;
  step: string;
  tier: "extraction" | "synthesis";
  schema: S;
  schemaName: string;
  system: string;
  user: string;
  maxTokens: number;
  effort?: Effort;
}

export interface UsageRecord {
  provider: string;
  model?: string | null;
  kind: "llm" | "search" | "fetch" | "data_api" | "email";
  operation: string;
  inputTokens?: number;
  outputTokens?: number;
  units?: number;
  costGbp: number;
  cached?: boolean;
}

const RETRY_BASE_MS = () => Number(process.env.MI_RETRY_BASE_MS ?? 2000);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function startOfUtcDay(d = new Date()): string {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())).toISOString();
}
export function startOfUtcMonth(d = new Date()): string {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1)).toISOString();
}

export function createRunContext(admin: AdminClient, job: JobRow, settings: OrgSettings): RunContext {
  const orgId = job.org_id;
  const state = (job.state ?? {}) as unknown as JobState;
  state.completed ??= [];
  state.warnings ??= [];
  state.stats ??= {};
  const models = resolveModels(settings.ai);
  const limits: BudgetLimits = settings.budgets;
  let jobSpent = Number(job.actual_cost_gbp ?? 0);

  const log: RunContext["log"] = async (level, message, data = {}) => {
    await admin.from("mi_job_logs").insert({
      org_id: orgId,
      job_id: job.id,
      level,
      step: job.current_step,
      message: redactSecrets(message).slice(0, 2000),
      data: toJson(JSON.parse(redactSecrets(JSON.stringify(data)))),
    });
  };

  const recordUsage: RunContext["recordUsage"] = async (u) => {
    await admin.from("mi_api_usage").insert({
      org_id: orgId,
      job_id: job.id,
      provider: u.provider,
      model: u.model ?? null,
      kind: u.kind,
      operation: u.operation,
      input_tokens: u.inputTokens ?? 0,
      output_tokens: u.outputTokens ?? 0,
      units: u.units ?? 1,
      cost_gbp: u.costGbp,
      cached: u.cached ?? false,
    });
    if (u.costGbp > 0) {
      const { data } = await admin.rpc("mi_add_job_cost", { p_job: job.id, p_cost: u.costGbp });
      if (typeof data === "number") jobSpent = data;
      else jobSpent += u.costGbp;
    }
  };

  async function spendSince(since: string): Promise<number> {
    const { data } = await admin.rpc("mi_org_spend", { p_org: orgId, p_since: since });
    return Number(data ?? 0);
  }

  const callAgent: RunContext["callAgent"] = async (args) => {
    const providerId = settings.ai.provider;
    const model = args.tier === "extraction" ? models.extraction : models.synthesis;
    const system = `${args.system}\n\n${UNTRUSTED_CONTENT_POLICY}`;
    const estimate = tokenCostGbp(model, estimateTokens(system + args.user), Math.round(args.maxTokens * 0.5), settings.ai.priceOverrides);

    const budget = checkBudget({
      nextCallEstimateGbp: estimate,
      jobSpentGbp: jobSpent,
      jobBudgetGbp: Number(job.budget_gbp),
      dailySpentGbp: await spendSince(startOfUtcDay()),
      monthlySpentGbp: await spendSince(startOfUtcMonth()),
      limits,
    });
    if (!budget.allowed) {
      await admin.from("mi_agent_runs").insert({
        org_id: orgId, job_id: job.id, agent: args.agent, step: args.step, provider: providerId, model,
        status: "budget_blocked", error: budget.reason ?? "budget",
      });
      throw new BudgetExceededError(budget.reason ?? "Budget exceeded");
    }

    let provider;
    try {
      provider = getAiProvider(providerId);
    } catch (err) {
      throw new FatalStepError(err instanceof Error ? err.message : String(err));
    }

    let lastError: unknown;
    let user = args.user;
    for (let attempt = 1; attempt <= 3; attempt++) {
      const started = Date.now();
      try {
        const res = await provider.generateStructured({
          system,
          user,
          schema: args.schema,
          schemaName: args.schemaName,
          model,
          maxTokens: args.maxTokens,
          effort: args.effort ?? (args.tier === "synthesis" ? settings.ai.synthesisEffort : "low"),
        });
        const cost = tokenCostGbp(res.model, res.inputTokens, res.outputTokens, settings.ai.priceOverrides);
        await recordUsage({ provider: providerId, model: res.model, kind: "llm", operation: `${args.agent}:${args.step}`, inputTokens: res.inputTokens, outputTokens: res.outputTokens, costGbp: cost });
        await admin.from("mi_agent_runs").insert({
          org_id: orgId, job_id: job.id, agent: args.agent, step: args.step, provider: providerId, model: res.model,
          status: "succeeded", attempt, input_tokens: res.inputTokens, output_tokens: res.outputTokens, cost_gbp: cost,
          duration_ms: Date.now() - started, output: toJson(res.data),
        });
        return res.data;
      } catch (err) {
        lastError = err;
        const ai = err instanceof AiError ? err : new AiError("transient", err instanceof Error ? err.message : String(err));
        const cost = tokenCostGbp(model, ai.inputTokens, ai.outputTokens, settings.ai.priceOverrides);
        if (cost > 0) await recordUsage({ provider: providerId, model, kind: "llm", operation: `${args.agent}:${args.step}:failed`, inputTokens: ai.inputTokens, outputTokens: ai.outputTokens, costGbp: cost });
        await admin.from("mi_agent_runs").insert({
          org_id: orgId, job_id: job.id, agent: args.agent, step: args.step, provider: providerId, model,
          status: ai.kind === "refusal" ? "refused" : ai.kind === "invalid_output" ? "invalid_output" : "failed",
          attempt, input_tokens: ai.inputTokens, output_tokens: ai.outputTokens, cost_gbp: cost,
          duration_ms: Date.now() - started, error: redactSecrets(ai.message).slice(0, 1000),
        });
        await log("warn", `${args.agent} attempt ${attempt} failed: ${ai.message}`, { kind: ai.kind });
        if (!ai.retryable) throw new FatalStepError(`${args.agent}: ${ai.message}`);
        if (ai.kind === "invalid_output") {
          user = `${args.user}\n\nYour previous response did not match the required JSON schema (${ai.message.slice(0, 300)}). Return only valid JSON for the schema.`;
        }
        if (attempt < 3) {
          // Rate limits (e.g. free-tier per-minute quotas) need longer waits than transient errors.
          const base = RETRY_BASE_MS();
          const wait =
            ai.kind === "rate_limit"
              ? Math.min(60_000, ai.retryAfterMs ?? base * 15 * attempt) * (base === 0 ? 0 : 1)
              : base * 4 ** (attempt - 1);
          await sleep(wait);
        }
      }
    }
    throw lastError instanceof Error ? lastError : new Error(String(lastError));
  };

  const saveState = async () => {
    await admin.from("mi_research_jobs").update({ state: toJson(state) }).eq("id", job.id);
  };

  return { admin, job, orgId, settings, state, log, callAgent, recordUsage, saveState };
}
