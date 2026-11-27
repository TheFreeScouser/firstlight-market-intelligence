"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { assertOwned, rateLimit, requireWriter } from "@/lib/auth";
import { createUserClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { attempt } from "@/lib/action-result";
import { toJson } from "@/lib/json";
import { enqueueJob } from "@/lib/jobs/queue";
import { kickWorker } from "@/lib/jobs/kick";
import { SCHEDULE_TASKS } from "@/lib/jobs/scheduler";

const WatchInput = z.object({
  name: z.string().trim().min(2).max(120),
  kind: z.enum(["industry", "market", "competitor", "regulation", "problem", "technology", "opportunity"]),
  keywords: z.array(z.string().trim().min(2).max(80)).max(20),
  market_id: z.uuid().nullable(),
  opportunity_id: z.uuid().nullable(),
  score_change_threshold: z.number().min(0).max(100),
  stale_after_days: z.number().int().min(1).max(365),
  email_alerts: z.boolean(),
});

export async function createWatchlist(input: z.input<typeof WatchInput>) {
  return attempt(async () => {
    const s = await requireWriter();
    const v = WatchInput.parse(input);
    if (v.keywords.length === 0 && !v.market_id && !v.opportunity_id) throw new Error("Add keywords or choose a market/opportunity to watch.");
    const supabase = await createUserClient();
    const { error } = await supabase.from("mi_watchlists").insert({ ...v, org_id: s.org.id, created_by: s.userId });
    if (error) throw new Error(error.message);
    revalidatePath("/watchlists");
  });
}

export async function toggleWatchlist(id: string, active: boolean) {
  return attempt(async () => {
    const s = await requireWriter();
    const supabase = await createUserClient();
    await supabase.from("mi_watchlists").update({ active }).eq("id", z.uuid().parse(id)).eq("org_id", s.org.id);
    revalidatePath("/watchlists");
  });
}

export async function deleteWatchlist(id: string) {
  return attempt(async () => {
    const s = await requireWriter();
    const supabase = await createUserClient();
    await supabase.from("mi_watchlists").delete().eq("id", z.uuid().parse(id)).eq("org_id", s.org.id);
    revalidatePath("/watchlists");
  });
}

export async function markAlerts(ids: string[] | "all") {
  return attempt(async () => {
    const s = await requireWriter();
    const supabase = await createUserClient();
    let q = supabase.from("mi_alerts").update({ read_at: new Date().toISOString() }).eq("org_id", s.org.id).is("read_at", null);
    if (ids !== "all") q = q.in("id", z.array(z.uuid()).max(500).parse(ids));
    await q;
    revalidatePath("/watchlists");
    revalidatePath("/", "layout");
  });
}

const ScheduleInput = z.object({
  name: z.string().trim().min(2).max(120),
  task: z.enum(Object.keys(SCHEDULE_TASKS) as [keyof typeof SCHEDULE_TASKS, ...(keyof typeof SCHEDULE_TASKS)[]]),
  cadence: z.enum(["daily", "weekly", "monthly"]),
  market_id: z.uuid().nullable(),
  depth: z.enum(["quick", "standard", "deep"]),
  budget_gbp: z.number().min(0.01).max(500).nullable(),
});

export async function createSchedule(input: z.input<typeof ScheduleInput>) {
  return attempt(async () => {
    const s = await requireWriter();
    const v = ScheduleInput.parse(input);
    if (SCHEDULE_TASKS[v.task].needsMarket && !v.market_id) throw new Error("This task needs a market.");
    const supabase = await createUserClient();
    const { error } = await supabase.from("mi_schedules").insert({
      org_id: s.org.id,
      name: v.name,
      task: v.task,
      cadence: v.cadence,
      config: toJson({ market_id: v.market_id ?? undefined, depth: v.depth, budget_gbp: v.budget_gbp ?? undefined }),
      paused: false,
      next_run_at: new Date().toISOString(),
      created_by: s.userId,
    });
    if (error) throw new Error(error.message);
    revalidatePath("/watchlists");
  });
}

export async function setSchedulePaused(id: string, paused: boolean) {
  return attempt(async () => {
    const s = await requireWriter();
    const supabase = await createUserClient();
    const patch: { paused: boolean; next_run_at?: string } = { paused };
    if (!paused) patch.next_run_at = new Date().toISOString();
    await supabase.from("mi_schedules").update(patch).eq("id", z.uuid().parse(id)).eq("org_id", s.org.id);
    revalidatePath("/watchlists");
  });
}

export async function deleteSchedule(id: string) {
  return attempt(async () => {
    const s = await requireWriter();
    const supabase = await createUserClient();
    await supabase.from("mi_schedules").delete().eq("id", z.uuid().parse(id)).eq("org_id", s.org.id);
    revalidatePath("/watchlists");
  });
}

/** Manual research control: run a scheduled task now (independently of its cadence). */
export async function runScheduleNow(id: string) {
  return attempt(async () => {
    const s = await requireWriter();
    const sid = z.uuid().parse(id);
    await assertOwned("mi_schedules", sid, s.org.id);
    await rateLimit(`schedule-run:${s.userId}`, 20, 3600);
    const admin = createAdminClient();
    const { data: sch } = await admin.from("mi_schedules").select("*").eq("id", sid).single();
    if (!sch) throw new Error("Schedule not found");
    const task = SCHEDULE_TASKS[sch.task as keyof typeof SCHEDULE_TASKS];
    const cfg = (sch.config ?? {}) as { market_id?: string; depth?: "quick" | "standard" | "deep"; budget_gbp?: number };
    const { job, needsApproval } = await enqueueJob(admin, {
      orgId: s.org.id,
      kind: task.kind,
      marketId: cfg.market_id ?? null,
      scheduleId: sid,
      mode: "firstlight",
      depth: sch.task === "deep_assessment" ? "deep" : cfg.depth ?? "quick",
      objective: `${task.label} (manual run of "${sch.name}")`,
      budgetGbp: cfg.budget_gbp ?? null,
      createdBy: s.userId,
    });
    if (!needsApproval) kickWorker(job.id);
    return job.id;
  });
}
