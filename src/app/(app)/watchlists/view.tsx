"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Pause, Play, Trash2, Zap } from "lucide-react";
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, EmptyState, Field, Input, NativeSelect, Notice, Table, TD, TH, THead, TR } from "@/components/ui/primitives";
import { Switch, Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/interactive";
import { useServerAction } from "@/components/common/use-action";
import { JobStatusBadge } from "@/components/common/job-status";
import { formatDate, humanise, relativeTime } from "@/lib/utils";
import { createSchedule, createWatchlist, deleteSchedule, deleteWatchlist, markAlerts, runScheduleNow, setSchedulePaused, toggleWatchlist } from "./actions";

type Alert = { id: string; kind: string; severity: string; title: string; body: string; created_at: string; read: boolean; opportunity_id: string | null; market_id: string | null; job_id: string | null };
type Watch = { id: string; name: string; kind: string; keywords: string[]; active: boolean; email: boolean; target: string | null; stale: number; threshold: number };
type Schedule = { id: string; name: string; task: string; cadence: string; paused: boolean; next_run_at: string | null; last_enqueued_at: string | null; lastJob: { id: string; status: string; created_at: string } | null; market: string | null };
type Opt = { id: string; name: string };

export function WatchlistsView(props: { initialTab: string; canWrite: boolean; alerts: Alert[]; watchlists: Watch[]; schedules: Schedule[]; markets: Opt[]; opportunities: Opt[]; tasks: { id: string; label: string; cadence: string; needsMarket: boolean }[] }) {
  const router = useRouter();
  const { pending, run } = useServerAction();
  const [showRead, setShowRead] = useState(false);
  const [w, setW] = useState({ name: "", kind: "industry", keywords: "", market_id: "", opportunity_id: "", score_change_threshold: 5, stale_after_days: 30, email_alerts: false });
  const [sc, setSc] = useState({ name: "", task: props.tasks[0]?.id ?? "demand_monitor", cadence: props.tasks[0]?.cadence ?? "daily", market_id: "", depth: "quick", budget: "" });
  const unread = props.alerts.filter((a) => !a.read).length;
  const visible = props.alerts.filter((a) => showRead || !a.read);
  const task = props.tasks.find((t) => t.id === sc.task);

  return (
    <Tabs defaultValue={props.initialTab}>
      <TabsList>
        <TabsTrigger value="alerts">Alerts {unread ? <Badge tone="accent" className="ml-1">{unread}</Badge> : null}</TabsTrigger>
        <TabsTrigger value="watchlists">Watchlists ({props.watchlists.length})</TabsTrigger>
        <TabsTrigger value="schedules">Scheduled intelligence ({props.schedules.length})</TabsTrigger>
      </TabsList>

      <TabsContent value="alerts">
        <Card>
          <CardHeader>
            <label className="flex items-center gap-2 text-xs"><Switch checked={showRead} onCheckedChange={setShowRead} />Show read alerts</label>
            {props.canWrite && unread > 0 ? <Button size="sm" variant="outline" disabled={pending} onClick={() => run(() => markAlerts("all"), "Marked as read")}>Mark all read</Button> : null}
          </CardHeader>
          <div className="divide-y divide-border">
            {visible.length === 0 ? <div className="p-4"><EmptyState title="No alerts">Alerts are raised when regulations, demand evidence, scores, competitors or opportunities change, or intelligence becomes outdated.</EmptyState></div> : null}
            {visible.map((a) => {
              const href = a.opportunity_id ? `/opportunities/${a.opportunity_id}` : a.market_id ? `/markets/${a.market_id}` : a.job_id ? `/jobs/${a.job_id}` : null;
              return (
                <div key={a.id} className={`flex items-start gap-3 px-4 py-2.5 ${a.read ? "opacity-60" : ""}`}>
                  <Badge tone={a.severity === "critical" ? "negative" : a.severity === "warning" ? "warning" : "info"}>{humanise(a.kind)}</Badge>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium">{href ? <Link href={href} className="hover:text-accent">{a.title}</Link> : a.title}</div>
                    {a.body ? <p className="whitespace-pre-line text-xs text-muted">{a.body}</p> : null}
                  </div>
                  <span className="shrink-0 text-[11px] text-muted">{relativeTime(a.created_at)}</span>
                  {props.canWrite && !a.read ? <Button size="sm" variant="ghost" onClick={() => run(() => markAlerts([a.id]), "Marked as read")}>Read</Button> : null}
                </div>
              );
            })}
          </div>
        </Card>
      </TabsContent>

      <TabsContent value="watchlists">
        <div className="grid gap-4 xl:grid-cols-[340px_minmax(0,1fr)]">
          {props.canWrite ? (
            <Card className="self-start">
              <CardHeader><CardTitle>New watchlist</CardTitle></CardHeader>
              <CardContent className="flex flex-col gap-3">
                <Field label="Name"><Input value={w.name} onChange={(e) => setW({ ...w, name: e.target.value })} /></Field>
                <Field label="Monitor">
                  <NativeSelect value={w.kind} onChange={(e) => setW({ ...w, kind: e.target.value })}>
                    {["industry", "market", "competitor", "regulation", "problem", "technology", "opportunity"].map((k) => <option key={k} value={k}>{humanise(k)}</option>)}
                  </NativeSelect>
                </Field>
                <Field label="Keywords (comma-separated)" hint="Matched against new evidence from research and monitoring jobs"><Input value={w.keywords} onChange={(e) => setW({ ...w, keywords: e.target.value })} placeholder="e.g. Making Tax Digital, MTD ITSA" /></Field>
                <Field label="Market (optional)"><NativeSelect value={w.market_id} onChange={(e) => setW({ ...w, market_id: e.target.value })}><option value="">—</option>{props.markets.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</NativeSelect></Field>
                <Field label="Opportunity (optional)"><NativeSelect value={w.opportunity_id} onChange={(e) => setW({ ...w, opportunity_id: e.target.value })}><option value="">—</option>{props.opportunities.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</NativeSelect></Field>
                <div className="grid grid-cols-2 gap-2">
                  <Field label="Score change alert (pts)"><Input type="number" min={0} value={w.score_change_threshold} onChange={(e) => setW({ ...w, score_change_threshold: Number(e.target.value) })} /></Field>
                  <Field label="Outdated after (days)"><Input type="number" min={1} value={w.stale_after_days} onChange={(e) => setW({ ...w, stale_after_days: Number(e.target.value) })} /></Field>
                </div>
                <label className="flex items-center gap-2 text-sm"><Switch checked={w.email_alerts} onCheckedChange={(c) => setW({ ...w, email_alerts: c })} />Email alerts</label>
                <Button variant="accent" disabled={pending || w.name.trim().length < 2} onClick={() => run(() => createWatchlist({ name: w.name, kind: w.kind as never, keywords: w.keywords.split(",").map((k) => k.trim()).filter(Boolean), market_id: w.market_id || null, opportunity_id: w.opportunity_id || null, score_change_threshold: w.score_change_threshold, stale_after_days: w.stale_after_days, email_alerts: w.email_alerts }), "Watchlist created", (r) => r.ok && setW({ ...w, name: "", keywords: "" }))}>
                  Create watchlist
                </Button>
              </CardContent>
            </Card>
          ) : null}
          <Card>
            <Table>
              <THead><tr><TH>Watchlist</TH><TH>Type</TH><TH>Keywords / target</TH><TH>Thresholds</TH><TH>Active</TH><TH /></tr></THead>
              <tbody>
                {props.watchlists.map((x) => (
                  <TR key={x.id}>
                    <TD className="font-medium">{x.name}{x.email ? <Badge tone="info" className="ml-1">email</Badge> : null}</TD>
                    <TD className="text-xs">{humanise(x.kind)}</TD>
                    <TD className="text-xs">{x.keywords.join(", ")}{x.target ? <div className="text-muted">{x.target}</div> : null}</TD>
                    <TD className="text-xs text-muted">±{x.threshold} pts · {x.stale}d</TD>
                    <TD><Switch checked={x.active} disabled={!props.canWrite} onCheckedChange={(c) => run(() => toggleWatchlist(x.id, c), c ? "Activated" : "Paused")} /></TD>
                    <TD>{props.canWrite ? <Button size="icon" variant="ghost" aria-label="Delete" onClick={() => run(() => deleteWatchlist(x.id), "Deleted")}><Trash2 /></Button> : null}</TD>
                  </TR>
                ))}
                {props.watchlists.length === 0 ? <TR><TD colSpan={6} className="py-6 text-center text-sm text-muted">No watchlists yet.</TD></TR> : null}
              </tbody>
            </Table>
          </Card>
        </div>
      </TabsContent>

      <TabsContent value="schedules">
        <Notice tone="info" className="mb-3">
          Schedules enqueue durable jobs when due. They run only when the worker is triggered (Vercel Cron, an external scheduler calling /api/worker/tick, or <code>npm run worker</code>). Expensive scheduled jobs still require approval; pause a schedule to stop it, or cancel an individual job mid-run.
        </Notice>
        <div className="grid gap-4 xl:grid-cols-[340px_minmax(0,1fr)]">
          {props.canWrite ? (
            <Card className="self-start">
              <CardHeader><CardTitle>New schedule</CardTitle></CardHeader>
              <CardContent className="flex flex-col gap-3">
                <Field label="Name"><Input value={sc.name} onChange={(e) => setSc({ ...sc, name: e.target.value })} /></Field>
                <Field label="Task">
                  <NativeSelect value={sc.task} onChange={(e) => { const t = props.tasks.find((x) => x.id === e.target.value); setSc({ ...sc, task: e.target.value, cadence: t?.cadence ?? sc.cadence }); }}>
                    {props.tasks.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
                  </NativeSelect>
                </Field>
                <Field label="Cadence"><NativeSelect value={sc.cadence} onChange={(e) => setSc({ ...sc, cadence: e.target.value })}><option value="daily">Daily</option><option value="weekly">Weekly</option><option value="monthly">Monthly</option></NativeSelect></Field>
                <Field label={`Market${task?.needsMarket ? " (required)" : " (optional)"}`}><NativeSelect value={sc.market_id} onChange={(e) => setSc({ ...sc, market_id: e.target.value })}><option value="">—</option>{props.markets.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</NativeSelect></Field>
                <div className="grid grid-cols-2 gap-2">
                  <Field label="Depth"><NativeSelect value={sc.depth} onChange={(e) => setSc({ ...sc, depth: e.target.value })}><option value="quick">Quick</option><option value="standard">Standard</option><option value="deep">Deep</option></NativeSelect></Field>
                  <Field label="Budget per run (£)"><Input type="number" min={0.01} step={0.5} value={sc.budget} onChange={(e) => setSc({ ...sc, budget: e.target.value })} placeholder="Default" /></Field>
                </div>
                <Button variant="accent" disabled={pending || sc.name.trim().length < 2} onClick={() => run(() => createSchedule({ name: sc.name, task: sc.task as never, cadence: sc.cadence as never, market_id: sc.market_id || null, depth: sc.depth as never, budget_gbp: sc.budget ? Number(sc.budget) : null }), "Schedule created", (r) => r.ok && setSc({ ...sc, name: "" }))}>
                  Create schedule
                </Button>
              </CardContent>
            </Card>
          ) : null}
          <Card>
            <Table>
              <THead><tr><TH>Schedule</TH><TH>Cadence</TH><TH>Next run</TH><TH>Last job</TH><TH /></tr></THead>
              <tbody>
                {props.schedules.map((x) => (
                  <TR key={x.id}>
                    <TD><div className="font-medium">{x.name}{x.paused ? <Badge tone="warning" className="ml-1">paused</Badge> : null}</div><div className="text-xs text-muted">{props.tasks.find((t) => t.id === x.task)?.label}{x.market ? ` · ${x.market}` : ""}</div></TD>
                    <TD className="text-xs">{humanise(x.cadence)}</TD>
                    <TD className="text-xs">{x.paused ? "—" : formatDate(x.next_run_at, true)}</TD>
                    <TD className="text-xs">{x.lastJob ? <Link href={`/jobs/${x.lastJob.id}`} className="inline-flex items-center gap-1"><JobStatusBadge status={x.lastJob.status} />{relativeTime(x.lastJob.created_at)}</Link> : <span className="text-muted">Never run</span>}</TD>
                    <TD className="whitespace-nowrap">
                      {props.canWrite ? (
                        <>
                          <Button size="icon" variant="ghost" title="Run now" aria-label="Run now" disabled={pending} onClick={() => run(() => runScheduleNow(x.id), "Job queued", (r) => { if (r.ok && r.data) router.push(`/jobs/${r.data}`); })}><Zap /></Button>
                          <Button size="icon" variant="ghost" title={x.paused ? "Resume" : "Pause"} aria-label={x.paused ? "Resume" : "Pause"} disabled={pending} onClick={() => run(() => setSchedulePaused(x.id, !x.paused), x.paused ? "Resumed" : "Paused")}>{x.paused ? <Play /> : <Pause />}</Button>
                          <Button size="icon" variant="ghost" title="Delete" aria-label="Delete" disabled={pending} onClick={() => run(() => deleteSchedule(x.id), "Deleted")}><Trash2 /></Button>
                        </>
                      ) : null}
                    </TD>
                  </TR>
                ))}
                {props.schedules.length === 0 ? <TR><TD colSpan={5} className="py-6 text-center text-sm text-muted">No schedules. Suggested: daily demand & regulatory monitoring, weekly competitor refresh, ranking recalculation and briefing, monthly deep assessment.</TD></TR> : null}
              </tbody>
            </Table>
          </Card>
        </div>
      </TabsContent>
    </Tabs>
  );
}
