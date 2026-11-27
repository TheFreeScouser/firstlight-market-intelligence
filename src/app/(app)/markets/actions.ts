"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { assertOwned, rateLimit, requireWriter } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { createUserClient } from "@/lib/supabase/server";
import { enqueueJob, approveJob, cancelJob, retryJob } from "@/lib/jobs/queue";
import { kickWorker } from "@/lib/jobs/kick";
import { attempt, errorMessage } from "@/lib/action-result";

const optionalText = (max = 300) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v ? v : undefined));

const ResearchInput = z
  .object({
    mode: z.enum(["firstlight", "general", "custom"]),
    depth: z.enum(["quick", "standard", "deep"]),
    objective: z.string().trim().min(10, "Describe the research objective in at least 10 characters.").max(2000),
    marketId: optionalText(40),
    marketName: optionalText(200),
    industry: optionalText(120),
    subIndustry: optionalText(120),
    businessModel: optionalText(200),
    customerSegment: optionalText(300),
    problem: optionalText(1000),
    region: z.string().trim().max(120).default("United Kingdom"),
    companySize: optionalText(60),
    turnover: optionalText(60),
    capital: optionalText(60),
    founderHours: optionalText(40),
    complexity: optionalText(40),
    desiredRevenue: optionalText(60),
    recurringPreference: optionalText(40),
    riskTolerance: optionalText(40),
    constraints: optionalText(2000),
    criteria: optionalText(2000),
    budget: z
      .string()
      .optional()
      .transform((v) => (v ? Number(v) : undefined))
      .pipe(z.number().min(0.01).max(500).optional()),
  })
  .refine((v) => v.marketId || v.marketName || v.industry || v.problem, { message: "Choose a market or enter a market, industry or problem." });

export type ActionState = { error?: string } | undefined;

export async function startResearch(_prev: ActionState, formData: FormData): Promise<ActionState> {
  let s;
  try {
    s = await requireWriter();
  } catch (e) {
    return { error: errorMessage(e) };
  }
  const parsed = ResearchInput.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input" };
  const v = parsed.data;
  try {
    await rateLimit(`research:${s.userId}`, 10, 3600);
  } catch (e) {
    return { error: errorMessage(e) };
  }

  const supabase = await createUserClient();
  let marketId = v.marketId && z.uuid().safeParse(v.marketId).success ? v.marketId : undefined;
  if (marketId) {
    const { data } = await supabase.from("mi_markets").select("id").eq("id", marketId).eq("org_id", s.org.id).maybeSingle();
    if (!data) return { error: "Market not found." };
  } else {
    let industryId: string | null = null;
    if (v.industry) {
      const { data: ind } = await supabase
        .from("mi_industries")
        .upsert({ org_id: s.org.id, name: v.industry }, { onConflict: "org_id,name" })
        .select("id")
        .single();
      industryId = ind?.id ?? null;
    }
    const name = v.marketName ?? [v.industry, v.subIndustry, v.customerSegment].filter(Boolean).join(" — ") ?? v.problem?.slice(0, 120);
    const { data: m, error } = await supabase
      .from("mi_markets")
      .insert({
        org_id: s.org.id,
        name: (name || v.problem?.slice(0, 120) || v.objective.slice(0, 120)).slice(0, 300),
        industry_id: industryId,
        geography: v.region,
        business_model: v.businessModel ?? null,
        customer_segment: v.customerSegment ?? null,
        problem_focus: v.problem ?? null,
        description: v.subIndustry ? `Sub-industry: ${v.subIndustry}` : "",
        created_by: s.userId,
      })
      .select("id")
      .single();
    if (error || !m) return { error: `Could not create market: ${error?.message}` };
    marketId = m.id;
  }

  const filters = {
    industry: v.industry,
    sub_industry: v.subIndustry,
    region: v.region,
    company_size: v.companySize,
    annual_turnover: v.turnover,
    available_investment_capital: v.capital,
    founder_time_availability: v.founderHours,
    technical_complexity: v.complexity,
    desired_revenue: v.desiredRevenue,
    recurring_revenue_preference: v.recurringPreference,
    risk_tolerance: v.riskTolerance,
    customer_segment: v.customerSegment,
    operational_problem: v.problem,
    business_model: v.businessModel,
    custom_constraints: v.constraints,
    custom_opportunity_criteria: v.criteria,
  };
  const admin = createAdminClient();
  const { job, needsApproval } = await enqueueJob(admin, {
    orgId: s.org.id,
    marketId,
    mode: v.mode,
    depth: v.depth,
    objective: v.objective,
    filters,
    budgetGbp: v.budget ?? null,
    createdBy: s.userId,
  });
  if (!needsApproval) kickWorker(job.id);
  revalidatePath("/markets");
  redirect(`/jobs/${job.id}`);
}

const JobId = z.uuid();

export async function approveJobAction(jobId: string, budget?: number) {
  return attempt(async () => {
  const s = await requireWriter();
  JobId.parse(jobId);
  await assertOwned("mi_research_jobs", jobId, s.org.id);
  const b = budget === undefined ? undefined : z.number().min(0.01).max(500).parse(budget);
  const ok = await approveJob(createAdminClient(), s.org.id, jobId, s.userId, b);
  if (ok) kickWorker(jobId);
  revalidatePath(`/jobs/${jobId}`);
  return ok;
  });
}

export async function cancelJobAction(jobId: string) {
  return attempt(async () => {
  const s = await requireWriter();
  JobId.parse(jobId);
  await assertOwned("mi_research_jobs", jobId, s.org.id);
  const r = await cancelJob(createAdminClient(), s.org.id, jobId);
  revalidatePath(`/jobs/${jobId}`);
  return r;
  });
}

export async function retryJobAction(jobId: string) {
  return attempt(async () => {
  const s = await requireWriter();
  JobId.parse(jobId);
  await assertOwned("mi_research_jobs", jobId, s.org.id);
  const ok = await retryJob(createAdminClient(), s.org.id, jobId);
  if (ok) kickWorker(jobId);
  revalidatePath(`/jobs/${jobId}`);
  return ok;
  });
}

export async function runQueuedNow() {
  return attempt(async () => {
  await requireWriter();
  await rateLimit("run-now", 30, 60);
  kickWorker();
  return true;
  });
}

export async function archiveMarket(marketId: string) {
  return attempt(async () => {
  const s = await requireWriter();
  const supabase = await createUserClient();
  await supabase.from("mi_markets").update({ archived: true }).eq("id", z.uuid().parse(marketId)).eq("org_id", s.org.id);
  revalidatePath("/markets");
  });
}

export async function rerunMarket(marketId: string, depth: "quick" | "standard" | "deep", kind: "market_research" | "competitor_refresh" | "monitor") {
  return attempt(async () => {
    const s = await requireWriter();
    const id = z.uuid().parse(marketId);
    await rateLimit(`research:${s.userId}`, 10, 3600);
    const supabase = await createUserClient();
    const { data: m } = await supabase.from("mi_markets").select("id, name, problem_focus, customer_segment").eq("id", id).eq("org_id", s.org.id).single();
    if (!m) throw new Error("Market not found");
    const objective =
      kind === "competitor_refresh"
        ? `Refresh competitor intelligence for ${m.name}`
        : kind === "monitor"
          ? `Monitor new demand and regulatory signals for ${m.name}`
          : `Research opportunities in ${m.name}${m.problem_focus ? ` focusing on ${m.problem_focus}` : ""}${m.customer_segment ? ` for ${m.customer_segment}` : ""}`;
    const { job, needsApproval } = await enqueueJob(createAdminClient(), {
      orgId: s.org.id,
      kind,
      marketId: id,
      mode: "firstlight",
      depth: z.enum(["quick", "standard", "deep"]).parse(depth),
      objective,
      createdBy: s.userId,
    });
    if (!needsApproval) kickWorker(job.id);
    revalidatePath(`/markets/${id}`);
    return job.id;
  });
}
