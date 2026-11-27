import Link from "next/link";
import { notFound } from "next/navigation";
import { requireSession, canWrite } from "@/lib/auth";
import { createUserClient } from "@/lib/supabase/server";
import { Badge, Card, CardContent, CardHeader, CardTitle, EmptyState, PageHeader, Table, TD, TH, THead, TR } from "@/components/ui/primitives";
import { ClassificationBadge, EvidenceTypeBadge, ScoreValue, StageBadge, SupplyBadge } from "@/components/common/badges";
import { JobStatusBadge } from "@/components/common/job-status";
import { GenerateReportButton } from "@/components/common/generate-report";
import { formatDate, humanise, relativeTime } from "@/lib/utils";
import { RerunControls } from "./client";

export const maxDuration = 60;

const FACTORS = ["political", "economic", "social", "technological", "legal", "environmental"] as const;
const FORCES = ["competitive_rivalry", "threat_of_new_entrants", "threat_of_substitutes", "supplier_power", "buyer_power"] as const;

export default async function MarketPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const s = await requireSession();
  const supabase = await createUserClient();
  const { data: m } = await supabase.from("mi_markets").select("*, mi_industries(name)").eq("id", id).eq("org_id", s.org.id).maybeSingle();
  if (!m) notFound();
  const [{ data: assessment }, { data: pestle }, { data: forces }, { data: signals }, { data: comps }, { data: opps }, { data: jobs }] = await Promise.all([
    supabase.from("mi_competitor_assessments").select("*").eq("market_id", id).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("mi_pestle_assessments").select("*").eq("market_id", id).order("created_at", { ascending: false }),
    supabase.from("mi_five_forces_assessments").select("*").eq("market_id", id).order("created_at", { ascending: false }),
    supabase.from("mi_demand_signals").select("id, title, demand_driver, basis, confidence, event_date, research_timestamp").eq("market_id", id).order("research_timestamp", { ascending: false }).limit(30),
    supabase.from("mi_market_competitors").select("relevance, mi_competitors(id, name, competitor_type, offering, website)").eq("market_id", id),
    supabase.from("mi_opportunities").select("id, name, ai_score, user_score, score_coverage, classification, validation_stage").eq("market_id", id).eq("archived", false),
    supabase.from("mi_research_jobs").select("id, objective, status, kind, created_at, actual_cost_gbp").eq("market_id", id).order("created_at", { ascending: false }).limit(10),
  ]);
  // Most recent assessment per factor/force (history retained in the database).
  const latestPestle = new Map<string, NonNullable<typeof pestle>>();
  const latestJob = pestle?.[0]?.job_id;
  for (const p of pestle ?? []) {
    if (p.job_id !== latestJob) continue;
    latestPestle.set(p.factor, [...(latestPestle.get(p.factor) ?? []), p]);
  }
  const latestForces = new Map<string, NonNullable<typeof forces>[number]>();
  for (const f of forces ?? []) if (!latestForces.has(f.force)) latestForces.set(f.force, f);

  return (
    <>
      <PageHeader
        title={m.name}
        description={`${(m.mi_industries as unknown as { name: string } | null)?.name ?? "Industry not set"} · ${m.geography}${m.last_researched_at ? ` · last researched ${formatDate(m.last_researched_at)}` : " · not yet researched"}`}
        actions={
          <>
            <GenerateReportButton type="industry_analysis" marketId={m.id} label="Industry report" />
            <GenerateReportButton type="competitor_landscape" marketId={m.id} label="Competitor landscape" />
            <GenerateReportButton type="demand_supply_gap" marketId={m.id} label="Gap analysis" />
          </>
        }
      />
      {canWrite(s.role) ? <Card className="mb-4"><CardContent className="flex flex-wrap items-center justify-between gap-2 py-3"><span className="text-sm text-muted">Run new research on this market (previous results are preserved).</span><RerunControls marketId={m.id} /></CardContent></Card> : null}

      <div className="grid gap-4 xl:grid-cols-3">
        <Card>
          <CardHeader><CardTitle>Supply-gap assessment</CardTitle><SupplyBadge value={assessment?.classification} /></CardHeader>
          <CardContent className="text-sm">
            {assessment ? (
              <>
                <p>{assessment.rationale}</p>
                <p className="mt-2 text-xs text-muted">{assessment.suppliers_identified} supplier(s) identified with evidence.</p>
                {assessment.unmet_requirements.length ? <ul className="mt-2 list-disc pl-4 text-xs">{assessment.unmet_requirements.map((u, i) => <li key={i}>{u}</li>)}</ul> : null}
                <ul className="mt-2 list-disc pl-4 text-[11px] text-muted">{assessment.caveats.map((c, i) => <li key={i}>{c}</li>)}</ul>
              </>
            ) : <p className="text-muted">Insufficiently researched.</p>}
          </CardContent>
        </Card>
        <Card className="xl:col-span-2">
          <CardHeader><CardTitle>Opportunities</CardTitle></CardHeader>
          {(opps ?? []).length === 0 ? <div className="p-4"><EmptyState title="No opportunities yet" /></div> : (
            <Table>
              <THead><tr><TH>Opportunity</TH><TH>Score</TH><TH>Classification</TH><TH>Stage</TH></tr></THead>
              <tbody>{(opps ?? []).map((o) => (
                <TR key={o.id}>
                  <TD><Link href={`/opportunities/${o.id}`} className="hover:text-accent">{o.name}</Link></TD>
                  <TD><ScoreValue score={o.user_score ?? o.ai_score} coverage={o.score_coverage} /></TD>
                  <TD><ClassificationBadge value={o.classification} /></TD>
                  <TD><StageBadge stage={o.validation_stage} /></TD>
                </TR>
              ))}</tbody>
            </Table>
          )}
        </Card>

        <Card className="xl:col-span-2">
          <CardHeader><CardTitle>PESTLE analysis</CardTitle><span className="text-xs text-muted">Latest research run</span></CardHeader>
          <CardContent className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {FACTORS.map((f) => (
              <div key={f} className="rounded-md border border-border p-2.5">
                <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">{f}</div>
                {(latestPestle.get(f) ?? []).length === 0 ? <p className="text-xs text-muted">Insufficient evidence</p> : null}
                {(latestPestle.get(f) ?? []).map((p) => (
                  <div key={p.id} className="mb-1.5 text-xs">
                    <div className="flex items-center gap-1.5 font-medium">{p.title} <Badge tone={p.impact === "positive" ? "positive" : p.impact === "negative" ? "negative" : "neutral"}>{p.impact}</Badge></div>
                    <p className="text-muted">{p.description}</p>
                    <div className="mt-0.5 flex items-center gap-1.5"><EvidenceTypeBadge type={p.basis} /><span className="text-muted">{p.evidence_ids.length} evidence · magnitude {p.magnitude ?? "?"}/10</span></div>
                  </div>
                ))}
              </div>
            ))}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Porter&apos;s Five Forces</CardTitle></CardHeader>
          <CardContent className="flex flex-col gap-2.5">
            {FORCES.map((f) => {
              const x = latestForces.get(f);
              const v = x?.intensity === null || x?.intensity === undefined ? null : Number(x.intensity);
              return (
                <div key={f} className="text-xs">
                  <div className="flex items-center justify-between"><span className="font-medium">{humanise(f)}</span><span className="tabular text-muted">{v === null ? "unknown" : `${v}/10`}</span></div>
                  <div className="mt-1 h-1.5 rounded-full bg-surface-2">{v !== null ? <div className="h-full rounded-full" style={{ width: `${v * 10}%`, background: v >= 7 ? "var(--negative)" : v >= 4 ? "var(--warning)" : "var(--positive)" }} /> : null}</div>
                  {x ? <p className="mt-1 text-muted">{x.rationale}</p> : null}
                </div>
              );
            })}
            <p className="text-[11px] text-muted">0 = weak force (favourable to a new entrant), 10 = strong force.</p>
          </CardContent>
        </Card>

        <Card className="xl:col-span-2">
          <CardHeader><CardTitle>Demand & regulatory signals</CardTitle><Link href="/demand" className="text-xs text-accent">All →</Link></CardHeader>
          <Table>
            <THead><tr><TH>Signal</TH><TH>Driver</TH><TH>Basis</TH><TH>Event</TH></tr></THead>
            <tbody>{(signals ?? []).map((x) => (
              <TR key={x.id}><TD>{x.title}</TD><TD className="text-xs text-muted">{humanise(x.demand_driver)}</TD><TD><EvidenceTypeBadge type={x.basis} /></TD><TD className="text-xs">{x.event_date ?? "—"}</TD></TR>
            ))}</tbody>
          </Table>
        </Card>
        <Card>
          <CardHeader><CardTitle>Suppliers</CardTitle><Link href="/competitors" className="text-xs text-accent">Register →</Link></CardHeader>
          <CardContent className="flex flex-col gap-2">
            {(comps ?? []).length === 0 ? <p className="text-sm text-muted">No suppliers recorded with evidence. This does not mean none exist.</p> : null}
            {(comps ?? []).map((c) => {
              const comp = c.mi_competitors as unknown as { id: string; name: string; competitor_type: string; offering: string | null };
              return (
                <div key={comp.id} className="text-sm">
                  <div className="flex items-center justify-between gap-2"><span className="font-medium">{comp.name}</span><Badge tone="info">{humanise(comp.competitor_type)}</Badge></div>
                  <p className="text-xs text-muted">{comp.offering}</p>
                </div>
              );
            })}
          </CardContent>
        </Card>
        <Card className="xl:col-span-3">
          <CardHeader><CardTitle>Research history</CardTitle></CardHeader>
          <CardContent className="flex flex-col gap-1.5">
            {(jobs ?? []).map((j) => (
              <Link key={j.id} href={`/jobs/${j.id}`} className="flex items-center gap-2 text-sm hover:text-accent">
                <JobStatusBadge status={j.status} /><span className="flex-1 truncate">{j.objective}</span><span className="text-xs text-muted">{humanise(j.kind)} · £{Number(j.actual_cost_gbp).toFixed(3)} · {relativeTime(j.created_at)}</span>
              </Link>
            ))}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
