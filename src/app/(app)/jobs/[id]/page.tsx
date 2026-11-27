import Link from "next/link";
import { notFound } from "next/navigation";
import { CheckCircle2, Circle, Loader2 } from "lucide-react";
import { requireSession } from "@/lib/auth";
import { createUserClient } from "@/lib/supabase/server";
import { stepsFor } from "@/lib/research/pipeline";
import { AutoRefresh } from "@/components/common/auto-refresh";
import { JobStatusBadge } from "@/components/common/job-status";
import { ClassificationBadge, ScoreValue } from "@/components/common/badges";
import { Card, CardContent, CardHeader, CardTitle, Notice, PageHeader, Progress, Stat, Table, TD, TH, THead, TR } from "@/components/ui/primitives";
import { cn, formatDate, formatGbp, formatNumber, humanise } from "@/lib/utils";
import { JobActions } from "./job-actions";

export const maxDuration = 60;

export default async function JobPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const s = await requireSession();
  const supabase = await createUserClient();
  const { data: job } = await supabase.from("mi_research_jobs").select("*").eq("id", id).eq("org_id", s.org.id).maybeSingle();
  if (!job) notFound();
  const [{ data: logs }, { data: runs }, { data: opps }, { data: report }, { count: sourceCount }, { count: evidenceCount }] = await Promise.all([
    supabase.from("mi_job_logs").select("*").eq("job_id", id).order("id", { ascending: false }).limit(200),
    supabase.from("mi_agent_runs").select("agent, step, model, status, attempt, input_tokens, output_tokens, cost_gbp, duration_ms, error, created_at").eq("job_id", id).order("created_at"),
    supabase.from("mi_opportunities").select("id, name, ai_score, user_score, score_coverage, classification").eq("job_id", id),
    supabase.from("mi_research_reports").select("id, title").eq("job_id", id).maybeSingle(),
    supabase.from("mi_job_sources").select("*", { count: "exact", head: true }).eq("job_id", id),
    supabase.from("mi_evidence").select("*", { count: "exact", head: true }).eq("job_id", id),
  ]);
  const state = (job.state ?? {}) as { completed?: string[]; warnings?: string[]; stats?: Record<string, number> };
  const completed = state.completed ?? [];
  const steps = stepsFor(job.kind);
  const active = ["queued", "running"].includes(job.status);
  const tokensIn = (runs ?? []).reduce((a, r) => a + r.input_tokens, 0);
  const tokensOut = (runs ?? []).reduce((a, r) => a + r.output_tokens, 0);

  return (
    <>
      <AutoRefresh active={active} />
      <PageHeader
        title="Research job"
        description={job.objective}
        actions={<JobActions id={job.id} status={job.status} budget={Number(job.budget_gbp)} estimate={Number(job.estimated_cost_gbp ?? 0)} />}
      />
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Stat label="Status" value={<JobStatusBadge status={job.status} />} sub={job.current_step ?? undefined} />
        <Stat label="Progress" value={`${job.progress}%`} sub={<Progress value={job.progress} />} />
        <Stat label="Actual cost" value={formatGbp(job.actual_cost_gbp, { decimals: 3 })} sub={`Estimate ${formatGbp(job.estimated_cost_gbp, { decimals: 2 })} · budget ${formatGbp(job.budget_gbp, { decimals: 2 })}`} />
        <Stat label="Tokens" value={formatNumber(tokensIn + tokensOut)} sub={`${formatNumber(tokensIn)} in · ${formatNumber(tokensOut)} out`} />
        <Stat label="Sources" value={sourceCount ?? 0} sub={`${state.stats?.sourcesFetched ?? 0} read`} />
        <Stat label="Verified evidence" value={evidenceCount ?? 0} sub={`${state.stats?.evidenceRejected ?? 0} unverifiable extracts rejected`} />
      </div>
      {job.status === "awaiting_approval" ? <Notice tone="warning" className="mb-4">This job&apos;s estimated cost exceeds your approval threshold or its budget. It will not run until approved.</Notice> : null}
      {job.status === "paused" ? <Notice tone="warning" className="mb-4">Paused: {job.error}. Partial results are saved; raise the budget to resume from the same step.</Notice> : null}
      {job.status === "failed" ? <Notice tone="negative" className="mb-4">Failed: {job.error}</Notice> : null}
      {job.status === "succeeded" && (state.warnings ?? []).length > 0 ? (
        <Notice tone="warning" className="mb-4"><ul className="list-disc pl-4">{state.warnings!.map((w, i) => <li key={i}>{w}</li>)}</ul></Notice>
      ) : null}
      {job.status === "queued" ? (
        <Notice tone="info" className="mb-4">Queued. Processing starts immediately in the background and continues on each scheduled worker tick. Long jobs run in time slices and resume automatically.</Notice>
      ) : null}

      <div className="grid gap-4 xl:grid-cols-[320px_minmax(0,1fr)]">
        <Card className="self-start">
          <CardHeader><CardTitle>Agent workflow</CardTitle></CardHeader>
          <CardContent className="flex flex-col gap-2">
            {steps.map((st) => {
              const done = completed.includes(st.name);
              const current = !done && job.current_step === st.label && job.status === "running";
              return (
                <div key={st.name} className="flex items-center gap-2 text-sm">
                  {done ? <CheckCircle2 className="size-4 text-positive" /> : current ? <Loader2 className="size-4 animate-spin text-accent" /> : <Circle className="size-4 text-muted/50" />}
                  <span className={cn(!done && !current && "text-muted")}>{st.label}</span>
                  <span className="ml-auto text-[11px] text-muted">{st.agent}</span>
                </div>
              );
            })}
            <div className="mt-2 border-t border-border pt-2 text-[11px] text-muted">
              Mode: {humanise(job.mode)} · Depth: {humanise(job.depth)} · Created {formatDate(job.created_at, true)}
              {job.finished_at ? ` · Finished ${formatDate(job.finished_at, true)}` : ""}
            </div>
          </CardContent>
        </Card>

        <div className="flex min-w-0 flex-col gap-4">
          {(opps ?? []).length > 0 || report ? (
            <Card>
              <CardHeader><CardTitle>Outputs</CardTitle>{report ? <Link className="text-xs text-accent" href={`/reports/${report.id}`}>Open report →</Link> : null}</CardHeader>
              <Table>
                <THead><tr><TH>Opportunity</TH><TH>Score</TH><TH>Classification</TH></tr></THead>
                <tbody>
                  {(opps ?? []).map((o) => (
                    <TR key={o.id}>
                      <TD><Link href={`/opportunities/${o.id}`} className="hover:text-accent">{o.name}</Link></TD>
                      <TD><ScoreValue score={o.user_score ?? o.ai_score} coverage={o.score_coverage} /></TD>
                      <TD><ClassificationBadge value={o.classification} /></TD>
                    </TR>
                  ))}
                </tbody>
              </Table>
            </Card>
          ) : null}
          <Card>
            <CardHeader><CardTitle>Agent executions</CardTitle><span className="text-xs text-muted">Every AI call is logged with tokens and cost</span></CardHeader>
            <Table>
              <THead><tr><TH>Agent</TH><TH>Model</TH><TH>Status</TH><TH className="text-right">Tokens in/out</TH><TH className="text-right">Cost</TH><TH className="text-right">Time</TH></tr></THead>
              <tbody>
                {(runs ?? []).map((r, i) => (
                  <TR key={i}>
                    <TD>{r.agent}{r.attempt > 1 ? <span className="text-xs text-muted"> (attempt {r.attempt})</span> : null}{r.error ? <div className="text-[11px] text-negative">{r.error}</div> : null}</TD>
                    <TD className="font-mono text-xs text-muted">{r.model}</TD>
                    <TD className={cn("text-xs", r.status === "succeeded" ? "text-positive" : "text-negative")}>{humanise(r.status)}</TD>
                    <TD className="text-right tabular text-xs">{formatNumber(r.input_tokens)} / {formatNumber(r.output_tokens)}</TD>
                    <TD className="text-right tabular text-xs">{formatGbp(r.cost_gbp, { decimals: 4 })}</TD>
                    <TD className="text-right tabular text-xs">{r.duration_ms ? `${(r.duration_ms / 1000).toFixed(1)}s` : "—"}</TD>
                  </TR>
                ))}
                {(runs ?? []).length === 0 ? <TR><TD colSpan={6} className="text-center text-xs text-muted">No AI calls yet.</TD></TR> : null}
              </tbody>
            </Table>
          </Card>
          <Card>
            <CardHeader><CardTitle>Execution log</CardTitle></CardHeader>
            <div className="max-h-96 overflow-y-auto font-mono text-[11px]">
              {(logs ?? []).map((l) => (
                <div key={l.id} className="flex gap-3 border-b border-border px-4 py-1 last:border-0">
                  <span className="shrink-0 text-muted">{new Date(l.created_at).toLocaleTimeString("en-GB")}</span>
                  <span className={cn("w-10 shrink-0 uppercase", l.level === "error" ? "text-negative" : l.level === "warn" ? "text-warning" : "text-muted")}>{l.level}</span>
                  <span className="break-words">{l.message}</span>
                </div>
              ))}
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}
