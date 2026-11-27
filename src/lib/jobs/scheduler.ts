/**
 * Scheduled intelligence (brief §18). Due schedules enqueue jobs with an
 * idempotency key per schedule-period, so a schedule fires at most once per
 * period even if the tick runs concurrently or repeatedly.
 */
import type { AdminClient } from "@/lib/supabase/admin";
import type { Database } from "@/lib/supabase/database.types";
import { enqueueJob, type NewJobInput } from "./queue";

type Schedule = Database["public"]["Tables"]["mi_schedules"]["Row"];

export const SCHEDULE_TASKS: Record<Schedule["task"] & string, { label: string; kind: NonNullable<NewJobInput["kind"]>; defaultCadence: "daily" | "weekly" | "monthly"; needsMarket: boolean }> = {
  demand_monitor: { label: "Monitor emerging demand signals", kind: "monitor", defaultCadence: "daily", needsMarket: true },
  regulatory_monitor: { label: "Monitor regulatory news", kind: "monitor", defaultCadence: "daily", needsMarket: true },
  watchlist_update: { label: "Update selected watchlists", kind: "monitor", defaultCadence: "daily", needsMarket: false },
  new_opportunities: { label: "Research new market opportunities", kind: "market_research", defaultCadence: "weekly", needsMarket: false },
  competitor_refresh: { label: "Refresh competitor intelligence", kind: "competitor_refresh", defaultCadence: "weekly", needsMarket: true },
  recalculate_rankings: { label: "Recalculate opportunity rankings", kind: "recalculate", defaultCadence: "weekly", needsMarket: false },
  executive_briefing: { label: "Generate executive briefing", kind: "briefing", defaultCadence: "weekly", needsMarket: false },
  deep_assessment: { label: "Deeper market assessment", kind: "market_research", defaultCadence: "monthly", needsMarket: true },
  pricing_review: { label: "Review pricing assumptions", kind: "recalculate", defaultCadence: "monthly", needsMarket: false },
  staleness_check: { label: "Identify outdated intelligence", kind: "staleness_check", defaultCadence: "weekly", needsMarket: false },
};

export function periodKey(cadence: string, at: Date): string {
  const y = at.getUTCFullYear();
  const m = String(at.getUTCMonth() + 1).padStart(2, "0");
  const d = String(at.getUTCDate()).padStart(2, "0");
  if (cadence === "daily") return `${y}-${m}-${d}`;
  if (cadence === "monthly") return `${y}-${m}`;
  // ISO week
  const date = new Date(Date.UTC(y, at.getUTCMonth(), at.getUTCDate()));
  const day = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((date.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
  return `${date.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

export function nextRunAfter(cadence: string, from: Date): Date {
  const n = new Date(from);
  if (cadence === "daily") n.setUTCDate(n.getUTCDate() + 1);
  else if (cadence === "weekly") n.setUTCDate(n.getUTCDate() + 7);
  else n.setUTCMonth(n.getUTCMonth() + 1);
  return n;
}

export async function enqueueDueSchedules(admin: AdminClient, now = new Date()) {
  const { data: due } = await admin
    .from("mi_schedules")
    .select("*")
    .eq("paused", false)
    .lte("next_run_at", now.toISOString())
    .limit(50);
  const results: { scheduleId: string; jobId?: string; created?: boolean; error?: string }[] = [];
  for (const s of due ?? []) {
    const task = SCHEDULE_TASKS[s.task as keyof typeof SCHEDULE_TASKS];
    const config = (s.config ?? {}) as { market_id?: string; objective?: string; depth?: "quick" | "standard" | "deep"; mode?: "firstlight" | "general" | "custom"; budget_gbp?: number };
    try {
      let objective = config.objective ?? task.label;
      if (config.market_id) {
        const { data: m } = await admin.from("mi_markets").select("name").eq("id", config.market_id).eq("org_id", s.org_id).maybeSingle();
        if (m) objective = `${task.label}: ${m.name}${config.objective ? ` — ${config.objective}` : ""}`;
      } else if (s.task === "watchlist_update") {
        const { data: lists } = await admin.from("mi_watchlists").select("keywords").eq("org_id", s.org_id).eq("active", true);
        const kws = [...new Set((lists ?? []).flatMap((l) => l.keywords))].slice(0, 12);
        if (kws.length === 0) throw new Error("No active watchlist keywords");
        objective = `Monitor UK developments for: ${kws.join(", ")}`;
      }
      if (task.needsMarket && !config.market_id) throw new Error("Schedule requires a market");
      const r = await enqueueJob(admin, {
        orgId: s.org_id,
        kind: task.kind,
        marketId: config.market_id ?? null,
        scheduleId: s.id,
        mode: config.mode ?? "firstlight",
        depth: s.task === "deep_assessment" ? "deep" : config.depth ?? "quick",
        objective,
        filters: s.task === "regulatory_monitor" ? { focus: "regulation" } : {},
        budgetGbp: config.budget_gbp ?? null,
        idempotencyKey: `schedule:${s.id}:${periodKey(s.cadence, now)}`,
      });
      results.push({ scheduleId: s.id, jobId: r.job.id, created: r.created });
    } catch (err) {
      results.push({ scheduleId: s.id, error: err instanceof Error ? err.message : String(err) });
    }
    await admin
      .from("mi_schedules")
      .update({ last_enqueued_at: now.toISOString(), next_run_at: nextRunAfter(s.cadence, now).toISOString() })
      .eq("id", s.id);
  }
  return results;
}
