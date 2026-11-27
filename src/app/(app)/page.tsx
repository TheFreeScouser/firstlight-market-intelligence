import Link from "next/link";
import type { Metadata } from "next";
import { ArrowRight } from "lucide-react";
import { requireSession } from "@/lib/auth";
import { createUserClient } from "@/lib/supabase/server";
import { getOrgSettings } from "@/lib/org-data";
import { STAGE_LABELS, VALIDATION_STAGES } from "@/lib/domain/validation";
import type { ReportContent } from "@/lib/reports/content";
import { Badge, Card, CardContent, CardHeader, CardTitle, EmptyState, PageHeader, Stat } from "@/components/ui/primitives";
import { ClassificationBadge, ConfidenceMeter, EvidenceTypeBadge, ScoreValue, StageBadge } from "@/components/common/badges";
import { JobStatusBadge } from "@/components/common/job-status";
import { DemandSupplyScatter, FunnelBars } from "@/components/charts/charts";
import { Heatmap } from "@/components/charts/heatmap";
import { formatDate, formatGbp, humanise, isoDaysAgo, relativeTime } from "@/lib/utils";

export const metadata: Metadata = { title: "Command Centre" };

interface NextAction {
  action: string;
  why: string;
  href: string;
  priority: "high" | "medium" | "low";
}

export default async function CommandCentre() {
  const s = await requireSession();
  const supabase = await createUserClient();
  const settings = await getOrgSettings(s.org.id);
  const org = s.org.id;
  const today = new Date().toISOString().slice(0, 10);
  const monthAgo = isoDaysAgo(30);

  const [
    { data: markets },
    { data: opps },
    { data: scores },
    { data: criteria },
    { count: signals30 },
    { data: assessments },
    { data: jobs },
    { data: regulatory },
    { data: alerts },
    { data: developments },
    { data: latestBriefing },
  ] = await Promise.all([
    supabase.from("mi_markets").select("id, name, last_researched_at").eq("org_id", org).eq("archived", false),
    supabase.from("mi_opportunities").select("id, name, market_id, ai_score, user_score, score_coverage, evidence_confidence, classification, validation_stage, suggested_retainer_gbp, annual_profit_potential_gbp, industry").eq("org_id", org).eq("archived", false),
    supabase.from("mi_opportunity_scores").select("opportunity_id, criterion_key, ai_score, user_score").eq("org_id", org),
    supabase.from("mi_scoring_criteria").select("key, label").eq("org_id", org).eq("active", true).order("sort_order"),
    supabase.from("mi_demand_signals").select("id", { count: "exact", head: true }).eq("org_id", org).gte("research_timestamp", monthAgo),
    supabase.from("mi_competitor_assessments").select("market_id, classification, created_at").eq("org_id", org).order("created_at", { ascending: false }),
    supabase.from("mi_research_jobs").select("id, objective, status, created_at, kind").eq("org_id", org).order("created_at", { ascending: false }).limit(8),
    supabase.from("mi_demand_signals").select("id, title, event_date, market_id").eq("org_id", org).eq("demand_driver", "regulatory_change").gte("event_date", today).order("event_date").limit(8),
    supabase.from("mi_alerts").select("id, title, severity, created_at, kind").eq("org_id", org).order("created_at", { ascending: false }).limit(8),
    supabase.from("mi_demand_signals").select("id, title, basis, industry, research_timestamp, source_url").eq("org_id", org).order("research_timestamp", { ascending: false }).limit(8),
    supabase.from("mi_research_reports").select("id, title, content, created_at").eq("org_id", org).in("report_type", ["industry_analysis", "weekly_briefing", "executive_briefing"]).order("created_at", { ascending: false }).limit(1).maybeSingle(),
  ]);

  const all = opps ?? [];
  const eff = (o: (typeof all)[number]) => (o.user_score ?? o.ai_score) === null ? null : Number(o.user_score ?? o.ai_score);
  const top = [...all].sort((a, b) => (eff(b) ?? -1) - (eff(a) ?? -1)).slice(0, 10);
  const highPriority = all.filter((o) => o.classification === "high_priority");
  const awaiting = all.filter((o) => ["researched", "shortlisted", "customer_discovery", "commercial_proposal", "paid_pilot"].includes(o.validation_stage));
  const validated = all.filter((o) => ["validated", "productised", "scaling"].includes(o.validation_stage));
  const latestSupply = new Map<string, string>();
  for (const a of assessments ?? []) if (!latestSupply.has(a.market_id)) latestSupply.set(a.market_id, a.classification);
  const gaps = [...latestSupply.values()].filter((c) => c === "underserved" || c === "potentially_underserved").length;
  const potentialMrr = [...highPriority, ...validated].reduce((sum, o) => sum + Number(o.suggested_retainer_gbp ?? 0), 0);

  // Heatmap: market × criterion mean effective score.
  const scoreRows = scores ?? [];
  const byOpp = new Map<string, Map<string, number>>();
  for (const sc of scoreRows) {
    const v = sc.user_score ?? sc.ai_score;
    if (v === null) continue;
    if (!byOpp.has(sc.opportunity_id)) byOpp.set(sc.opportunity_id, new Map());
    byOpp.get(sc.opportunity_id)!.set(sc.criterion_key, Number(v));
  }
  const heatRows = (markets ?? [])
    .map((m) => {
      const mOpps = all.filter((o) => o.market_id === m.id);
      const values = (criteria ?? []).map((c) => {
        const vals = mOpps.map((o) => byOpp.get(o.id)?.get(c.key)).filter((v): v is number => v !== undefined);
        return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
      });
      return { id: m.id, label: m.name, href: `/markets/${m.id}`, values, n: mOpps.length };
    })
    .filter((r) => r.n > 0)
    .slice(0, 12);

  const scatter = all
    .map((o) => {
      const m = byOpp.get(o.id);
      const demand = m?.get("customer_demand");
      const gap = m?.get("competitor_gap");
      if (demand === undefined || gap === undefined) return null;
      return { id: o.id, name: o.name, x: gap, y: demand, z: Number(o.annual_profit_potential_gbp ?? 1), group: o.industry ?? "", meta: `score ${eff(o)?.toFixed(0) ?? "n/a"}` };
    })
    .filter((p): p is NonNullable<typeof p> => p !== null);

  const funnel = VALIDATION_STAGES.map((st) => ({ stage: STAGE_LABELS[st], count: all.filter((o) => o.validation_stage === st).length }));

  // Explainable next actions: each states why and links to the supporting record.
  const actions: NextAction[] = [];
  for (const j of (jobs ?? []).filter((j) => j.status === "awaiting_approval")) actions.push({ action: "Approve or cancel research job", why: `Estimated cost exceeds your approval threshold: “${j.objective.slice(0, 80)}”.`, href: `/jobs/${j.id}`, priority: "high" });
  for (const o of all.filter((o) => (eff(o) ?? 0) >= settings.scoring.investigate && Number(o.evidence_confidence ?? 0) < 30).slice(0, 3)) {
    actions.push({ action: `Strengthen evidence for “${o.name}”`, why: `Scores ${eff(o)?.toFixed(0)} but evidence confidence is only ${Number(o.evidence_confidence ?? 0).toFixed(0)}/100 — investigate before investing.`, href: `/opportunities/${o.id}`, priority: "high" });
  }
  for (const o of highPriority.filter((o) => ["researched", "shortlisted"].includes(o.validation_stage)).slice(0, 3)) {
    actions.push({ action: `Start customer discovery for “${o.name}”`, why: "High-priority score with no customer evidence yet. Past-behaviour interviews are the next validation gate.", href: `/validation/${o.id}`, priority: "high" });
  }
  for (const j of (jobs ?? []).filter((j) => j.status === "failed" || j.status === "paused").slice(0, 2)) actions.push({ action: `Review ${j.status} job`, why: j.objective.slice(0, 100), href: `/jobs/${j.id}`, priority: "medium" });
  for (const m of (markets ?? []).filter((m) => !m.last_researched_at || m.last_researched_at < monthAgo).slice(0, 2)) actions.push({ action: `Refresh research on “${m.name}”`, why: m.last_researched_at ? `Last researched ${formatDate(m.last_researched_at)}; intelligence may be outdated.` : "Market has not completed research.", href: `/markets/${m.id}`, priority: "low" });
  const briefing = latestBriefing?.content as unknown as ReportContent | undefined;
  for (const a of (briefing?.nextActions ?? []).slice(0, 3)) actions.push({ action: a.action, why: `From the latest executive briefing${a.rationale ? `: ${a.rationale}` : ""}.`, href: `/reports/${latestBriefing!.id}`, priority: (a.priority as NextAction["priority"]) ?? "medium" });

  return (
    <>
      <PageHeader
        title="Command Centre"
        description="Find strong demand. Identify insufficient supply. Validate willingness to pay. Productise the solution. Maximise profit per hour."
      />
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-8">
        <Stat label="Markets researched" value={(markets ?? []).filter((m) => m.last_researched_at).length} sub={`${markets?.length ?? 0} total`} />
        <Stat label="Opportunities" value={all.length} />
        <Stat label="High priority" value={highPriority.length} tone={highPriority.length ? "positive" : undefined} sub="Score-based, unvalidated" />
        <Stat label="Demand signals (30d)" value={signals30 ?? 0} />
        <Stat label="Supplier gaps" value={gaps} sub="Under- or potentially underserved" />
        <Stat label="Awaiting validation" value={awaiting.length} />
        <Stat label="Validated" value={validated.length} tone={validated.length ? "positive" : undefined} sub="Customer evidence" />
        <Stat label="Potential MRR" value={formatGbp(potentialMrr)} sub="Estimate: high-priority + validated" />
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader><CardTitle>Top 10 market opportunities</CardTitle><Link href="/opportunities" className="text-xs text-accent">All →</Link></CardHeader>
          {top.length === 0 ? (
            <div className="p-4"><EmptyState title="No opportunities yet" action={<Link className="text-sm text-accent" href="/markets">Start market research →</Link>}>Research jobs discover specific, evidence-linked opportunities.</EmptyState></div>
          ) : (
            <div className="divide-y divide-border">
              {top.map((o, i) => (
                <Link key={o.id} href={`/opportunities/${o.id}`} className="flex items-center gap-3 px-4 py-2 hover:bg-surface-2">
                  <span className="w-5 text-xs tabular text-muted">{i + 1}</span>
                  <span className="min-w-0 flex-1 truncate text-sm">{o.name}</span>
                  <ConfidenceMeter value={o.evidence_confidence} />
                  <ClassificationBadge value={o.classification} />
                  <span className="w-24 text-right"><ScoreValue score={eff(o)} coverage={o.score_coverage} /></span>
                </Link>
              ))}
            </div>
          )}
        </Card>
        <Card>
          <CardHeader><CardTitle>Recommended next actions</CardTitle></CardHeader>
          <CardContent className="flex flex-col gap-2">
            {actions.length === 0 ? <p className="text-sm text-muted">No actions right now.</p> : null}
            {actions.slice(0, 8).map((a, i) => (
              <Link key={i} href={a.href} className="group rounded-md border border-border p-2.5 hover:border-accent">
                <div className="flex items-start justify-between gap-2">
                  <span className="text-sm font-medium">{a.action}</span>
                  <Badge tone={a.priority === "high" ? "accent" : "neutral"}>{a.priority}</Badge>
                </div>
                <p className="mt-0.5 text-xs text-muted">{a.why}</p>
                <span className="mt-1 inline-flex items-center gap-1 text-[11px] text-accent">Evidence <ArrowRight className="size-3" /></span>
              </Link>
            ))}
          </CardContent>
        </Card>

        <Card className="xl:col-span-2">
          <CardHeader><CardTitle>Market attractiveness heatmap</CardTitle><span className="text-xs text-muted">Mean criterion score by market · hatched = insufficient evidence</span></CardHeader>
          <CardContent><Heatmap rows={heatRows} columns={(criteria ?? []).map((c) => ({ key: c.key, label: c.label }))} /></CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Opportunity validation funnel</CardTitle></CardHeader>
          <CardContent><FunnelBars data={funnel} /></CardContent>
        </Card>

        <Card className="xl:col-span-2">
          <CardHeader><CardTitle>Demand versus supply</CardTitle><span className="text-xs text-muted">Bubble size = profit potential (estimate). Click for the full report.</span></CardHeader>
          <CardContent><DemandSupplyScatter points={scatter} /></CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Upcoming regulatory changes</CardTitle></CardHeader>
          <CardContent className="flex flex-col gap-2">
            {(regulatory ?? []).length === 0 ? <p className="text-sm text-muted">No dated regulatory changes recorded.</p> : null}
            {(regulatory ?? []).map((r) => (
              <Link key={r.id} href="/demand?driver=regulatory_change" className="flex items-start gap-2 text-sm hover:text-accent">
                <Badge tone="warning" className="shrink-0 tabular">{formatDate(r.event_date)}</Badge>
                <span>{r.title}</span>
              </Link>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Recent industry developments</CardTitle><Link href="/demand" className="text-xs text-accent">All signals →</Link></CardHeader>
          <CardContent className="flex flex-col gap-2">
            {(developments ?? []).length === 0 ? <p className="text-sm text-muted">No signals yet.</p> : null}
            {(developments ?? []).map((d) => (
              <div key={d.id} className="text-sm">
                <div className="flex items-start justify-between gap-2"><span>{d.title}</span><EvidenceTypeBadge type={d.basis} /></div>
                <div className="text-[11px] text-muted">{d.industry ?? ""} · {relativeTime(d.research_timestamp)}{d.source_url ? <> · <a href={d.source_url} target="_blank" rel="noopener noreferrer nofollow" className="text-accent">source</a></> : null}</div>
              </div>
            ))}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Latest intelligence alerts</CardTitle><Link href="/watchlists" className="text-xs text-accent">All →</Link></CardHeader>
          <CardContent className="flex flex-col gap-2">
            {(alerts ?? []).length === 0 ? <p className="text-sm text-muted">No alerts.</p> : null}
            {(alerts ?? []).map((a) => (
              <div key={a.id} className="flex items-start gap-2 text-sm">
                <Badge tone={a.severity === "critical" ? "negative" : a.severity === "warning" ? "warning" : "info"}>{humanise(a.kind)}</Badge>
                <span className="flex-1">{a.title}</span>
                <span className="shrink-0 text-[11px] text-muted">{relativeTime(a.created_at)}</span>
              </div>
            ))}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Recent research activity</CardTitle><Link href="/markets" className="text-xs text-accent">Explorer →</Link></CardHeader>
          <CardContent className="flex flex-col gap-2">
            {(jobs ?? []).length === 0 ? <p className="text-sm text-muted">No research jobs yet.</p> : null}
            {(jobs ?? []).map((j) => (
              <Link key={j.id} href={`/jobs/${j.id}`} className="flex items-start gap-2 text-sm hover:text-accent">
                <JobStatusBadge status={j.status} />
                <span className="line-clamp-1 flex-1">{j.objective}</span>
                <span className="shrink-0 text-[11px] text-muted">{relativeTime(j.created_at)}</span>
              </Link>
            ))}
          </CardContent>
        </Card>
      </div>
      {validated.length > 0 ? (
        <div className="mt-4 flex flex-wrap gap-2 text-xs text-muted">Validated: {validated.map((o) => <Link key={o.id} href={`/opportunities/${o.id}`}><StageBadge stage={o.validation_stage} /> {o.name}</Link>)}</div>
      ) : null}
    </>
  );
}
