import type { Metadata } from "next";
import { requireSession, canWrite } from "@/lib/auth";
import { createUserClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/ui/primitives";
import { SCHEDULE_TASKS } from "@/lib/jobs/scheduler";
import { WatchlistsView } from "./view";

export const metadata: Metadata = { title: "Watchlists & Alerts" };
export const maxDuration = 60;

export default async function WatchlistsPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const s = await requireSession();
  const { tab } = await searchParams;
  const supabase = await createUserClient();
  const [{ data: alerts }, { data: lists }, { data: schedules }, { data: markets }, { data: opps }, { data: scheduleJobs }] = await Promise.all([
    supabase.from("mi_alerts").select("*").eq("org_id", s.org.id).order("created_at", { ascending: false }).limit(300),
    supabase.from("mi_watchlists").select("*, mi_markets(name), mi_opportunities(name)").eq("org_id", s.org.id).order("created_at", { ascending: false }),
    supabase.from("mi_schedules").select("*").eq("org_id", s.org.id).order("created_at"),
    supabase.from("mi_markets").select("id, name").eq("org_id", s.org.id).eq("archived", false).order("name"),
    supabase.from("mi_opportunities").select("id, name").eq("org_id", s.org.id).eq("archived", false).order("name"),
    supabase.from("mi_research_jobs").select("id, schedule_id, status, created_at").eq("org_id", s.org.id).not("schedule_id", "is", null).order("created_at", { ascending: false }).limit(200),
  ]);
  const lastJob = new Map<string, { id: string; status: string; created_at: string }>();
  for (const j of scheduleJobs ?? []) if (j.schedule_id && !lastJob.has(j.schedule_id)) lastJob.set(j.schedule_id, j);
  return (
    <>
      <PageHeader title="Watchlists & Alerts" description="Monitor industries, markets, competitors, regulations, problems, technologies and opportunities. Alerts appear here and, optionally, by email." />
      <WatchlistsView
        initialTab={tab ?? "alerts"}
        canWrite={canWrite(s.role)}
        alerts={(alerts ?? []).map((a) => ({ id: a.id, kind: a.kind, severity: a.severity, title: a.title, body: a.body, created_at: a.created_at, read: Boolean(a.read_at), opportunity_id: a.opportunity_id, market_id: a.market_id, job_id: a.job_id }))}
        watchlists={(lists ?? []).map((w) => ({ id: w.id, name: w.name, kind: w.kind, keywords: w.keywords, active: w.active, email: w.email_alerts, target: (w.mi_markets as unknown as { name: string } | null)?.name ?? (w.mi_opportunities as unknown as { name: string } | null)?.name ?? null, stale: w.stale_after_days, threshold: Number(w.score_change_threshold) }))}
        schedules={(schedules ?? []).map((x) => ({ id: x.id, name: x.name, task: x.task, cadence: x.cadence, paused: x.paused, next_run_at: x.next_run_at, last_enqueued_at: x.last_enqueued_at, lastJob: lastJob.get(x.id) ?? null, market: (markets ?? []).find((m) => m.id === (x.config as { market_id?: string }).market_id)?.name ?? null }))}
        markets={markets ?? []}
        opportunities={opps ?? []}
        tasks={Object.entries(SCHEDULE_TASKS).map(([k, v]) => ({ id: k, label: v.label, cadence: v.defaultCadence, needsMarket: v.needsMarket }))}
      />
    </>
  );
}
