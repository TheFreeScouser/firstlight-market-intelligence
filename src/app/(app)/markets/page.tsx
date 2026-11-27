import Link from "next/link";
import type { Metadata } from "next";
import { requireSession, canWrite } from "@/lib/auth";
import { createUserClient } from "@/lib/supabase/server";
import { depthEstimates, getOrgSettings, providerReady, searchReady } from "@/lib/org-data";
import { Badge, Card, CardContent, CardHeader, CardTitle, CardDescription, EmptyState, PageHeader, Progress, Table, TD, TH, THead, TR } from "@/components/ui/primitives";
import { SupplyBadge } from "@/components/common/badges";
import { JobStatusBadge } from "@/components/common/job-status";
import { formatDate, formatGbp, humanise, relativeTime } from "@/lib/utils";
import { ResearchForm } from "./research-form";

export const metadata: Metadata = { title: "Market Explorer" };
export const maxDuration = 60;

export default async function MarketsPage() {
  const s = await requireSession();
  const supabase = await createUserClient();
  const settings = await getOrgSettings(s.org.id);
  const [{ data: markets }, { data: jobs }, { data: assessments }, { data: opps }] = await Promise.all([
    supabase.from("mi_markets").select("id, name, geography, last_researched_at, created_at, mi_industries(name)").eq("org_id", s.org.id).eq("archived", false).order("created_at", { ascending: false }),
    supabase.from("mi_research_jobs").select("id, objective, kind, mode, depth, status, progress, current_step, estimated_cost_gbp, actual_cost_gbp, created_at, market_id").eq("org_id", s.org.id).order("created_at", { ascending: false }).limit(25),
    supabase.from("mi_competitor_assessments").select("market_id, classification, created_at").eq("org_id", s.org.id).order("created_at", { ascending: false }),
    supabase.from("mi_opportunities").select("market_id").eq("org_id", s.org.id).eq("archived", false),
  ]);
  const latestSupply = new Map<string, string>();
  for (const a of assessments ?? []) if (!latestSupply.has(a.market_id)) latestSupply.set(a.market_id, a.classification);
  const oppCount = new Map<string, number>();
  for (const o of opps ?? []) if (o.market_id) oppCount.set(o.market_id, (oppCount.get(o.market_id) ?? 0) + 1);

  return (
    <>
      <PageHeader
        title="Market Explorer"
        description="Start AI-assisted research into an industry, sub-industry, business model, region, customer segment or operational problem. Every finding is stored with its source evidence."
      />
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_420px]">
        <Card>
          <CardHeader>
            <div>
              <CardTitle>New research</CardTitle>
              <CardDescription>Default geography: United Kingdom. Estimated costs use your configured models and price list.</CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            <ResearchForm
              markets={(markets ?? []).map((m) => ({ id: m.id, name: m.name }))}
              estimates={depthEstimates(settings)}
              approvalThreshold={settings.budgets.approvalThresholdGbp}
              providerReady={providerReady(settings)}
              searchReady={searchReady(settings)}
              canWrite={canWrite(s.role)}
            />
          </CardContent>
        </Card>
        <Card className="self-start">
          <CardHeader><CardTitle>Research jobs</CardTitle><Link href="/watchlists?tab=schedules" className="text-xs text-accent">Schedules →</Link></CardHeader>
          <div className="max-h-[640px] divide-y divide-border overflow-y-auto">
            {(jobs ?? []).length === 0 ? <div className="p-4"><EmptyState title="No research yet">Start your first research job.</EmptyState></div> : null}
            {(jobs ?? []).map((j) => (
              <Link key={j.id} href={`/jobs/${j.id}`} className="block px-4 py-2.5 hover:bg-surface-2">
                <div className="flex items-start justify-between gap-2">
                  <span className="line-clamp-2 text-sm">{j.objective}</span>
                  <JobStatusBadge status={j.status} />
                </div>
                <div className="mt-1 flex items-center gap-2 text-[11px] text-muted">
                  <span>{humanise(j.kind)} · {humanise(j.depth)}</span>
                  <span>·</span>
                  <span className="tabular">{formatGbp(j.actual_cost_gbp, { decimals: 2 })} / est. {formatGbp(j.estimated_cost_gbp, { decimals: 2 })}</span>
                  <span className="ml-auto">{relativeTime(j.created_at)}</span>
                </div>
                {j.status === "running" || j.status === "queued" ? <Progress value={j.progress} className="mt-1.5" /> : null}
              </Link>
            ))}
          </div>
        </Card>
      </div>

      <Card className="mt-4">
        <CardHeader><CardTitle>Markets</CardTitle><span className="text-xs text-muted">{markets?.length ?? 0} researched or queued</span></CardHeader>
        {(markets ?? []).length === 0 ? (
          <div className="p-4"><EmptyState title="No markets yet">Markets are created when you start research.</EmptyState></div>
        ) : (
          <Table>
            <THead><tr><TH>Market</TH><TH>Industry</TH><TH>Geography</TH><TH>Supply</TH><TH>Opportunities</TH><TH>Last researched</TH></tr></THead>
            <tbody>
              {(markets ?? []).map((m) => (
                <TR key={m.id}>
                  <TD><Link href={`/markets/${m.id}`} className="font-medium hover:text-accent">{m.name}</Link></TD>
                  <TD className="text-muted">{(m.mi_industries as unknown as { name: string } | null)?.name ?? "—"}</TD>
                  <TD className="text-muted">{m.geography}</TD>
                  <TD><SupplyBadge value={latestSupply.get(m.id)} /></TD>
                  <TD className="tabular">{oppCount.get(m.id) ?? 0}</TD>
                  <TD className="text-muted">{m.last_researched_at ? formatDate(m.last_researched_at) : <Badge tone="neutral">Not yet</Badge>}</TD>
                </TR>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
    </>
  );
}
