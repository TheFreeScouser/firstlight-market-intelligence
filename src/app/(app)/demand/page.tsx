import Link from "next/link";
import type { Metadata } from "next";
import { ExternalLink } from "lucide-react";
import { ExportLink } from "@/components/common/export-link";
import { requireSession } from "@/lib/auth";
import { createUserClient } from "@/lib/supabase/server";
import { Card, PageHeader, Stat } from "@/components/ui/primitives";
import { DataTable } from "@/components/common/data-table";
import { ConfidenceBadge, EvidenceTypeBadge, FreshnessBadge } from "@/components/common/badges";
import { EVIDENCE_TYPE_LABELS, type EvidenceType } from "@/lib/domain/evidence";
import { formatDate, humanise } from "@/lib/utils";

export const metadata: Metadata = { title: "Demand Intelligence" };

export default async function DemandPage({ searchParams }: { searchParams: Promise<{ driver?: string }> }) {
  const s = await requireSession();
  const { driver } = await searchParams;
  const supabase = await createUserClient();
  const { data: signals } = await supabase
    .from("mi_demand_signals")
    .select("*, mi_markets(id, name), mi_demand_signal_evidence(evidence_id), mi_opportunity_signals(opportunity_id, mi_opportunities(id, name))")
    .eq("org_id", s.org.id)
    .order("research_timestamp", { ascending: false })
    .limit(1000);
  const list = signals ?? [];
  const byDriver = new Map<string, number>();
  for (const x of list) byDriver.set(x.demand_driver, (byDriver.get(x.demand_driver) ?? 0) + 1);
  const topDrivers = [...byDriver.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);
  const rows = list.map((x) => {
    const market = x.mi_markets as unknown as { id: string; name: string } | null;
    const opps = ((x.mi_opportunity_signals as unknown as { mi_opportunities: { id: string; name: string } | null }[]) ?? []).map((r) => r.mi_opportunities).filter(Boolean) as { id: string; name: string }[];
    const evidenceCount = ((x.mi_demand_signal_evidence as unknown as unknown[]) ?? []).length;
    return {
      id: x.id,
      search: `${x.title} ${x.description} ${x.industry ?? ""} ${market?.name ?? ""}`,
      filters: { driver: humanise(x.demand_driver), basis: EVIDENCE_TYPE_LABELS[x.basis as EvidenceType], confidence: x.confidence, industry: x.industry ?? "Unspecified" },
      sort: { title: x.title, published: x.publication_date, event: x.event_date, researched: x.research_timestamp },
      cells: {
        title: (
          <div className="min-w-80 max-w-xl">
            <div className="font-medium">{x.title}</div>
            <p className="mt-0.5 text-xs text-muted">{x.description}</p>
            {x.evidence_extract ? <blockquote className="mt-1 border-l-2 border-gold pl-2 text-xs italic text-muted">“{x.evidence_extract.slice(0, 280)}”</blockquote> : null}
            <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px]">
              {x.source_url ? <a href={x.source_url} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex items-center gap-1 text-accent"><ExternalLink className="size-3" />Source</a> : null}
              <span className="text-muted">{evidenceCount} evidence record(s)</span>
              {market ? <Link className="text-accent" href={`/markets/${market.id}`}>{market.name}</Link> : null}
              {opps.map((o) => <Link key={o.id} className="text-accent" href={`/opportunities/${o.id}`}>→ {o.name.slice(0, 50)}</Link>)}
            </div>
          </div>
        ),
        driver: <span className="text-xs">{humanise(x.demand_driver)}</span>,
        basis: <EvidenceTypeBadge type={x.basis} />,
        confidence: <ConfidenceBadge level={x.confidence} />,
        impact: <span className="text-xs">{x.estimated_commercial_impact ?? <span className="text-muted">Insufficient evidence</span>}</span>,
        published: <div className="flex flex-col items-start gap-1 text-xs">{formatDate(x.publication_date)}<FreshnessBadge date={x.publication_date} /></div>,
        event: <span className="text-xs">{x.event_date ? formatDate(x.event_date) : "—"}</span>,
        researched: <span className="text-xs text-muted">{formatDate(x.research_timestamp)}</span>,
      },
    };
  });
  const opts = (k: "driver" | "basis" | "confidence" | "industry") => [...new Set(rows.map((r) => r.filters[k]))].sort();
  return (
    <>
      <PageHeader
        title="Demand Intelligence"
        description="Signals extracted from public sources, each backed by verbatim evidence. Observed evidence (verified facts, reported claims) is labelled separately from AI interpretation."
        actions={<ExportLink href="/api/export/signals?format=csv">Export CSV</ExportLink>}
      />
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-5">
        <Stat label="Signals" value={list.length} />
        {topDrivers.map(([d, n]) => <Stat key={d} label={humanise(d)} value={n} />)}
      </div>
      <Card>
        <DataTable
          columns={[
            { key: "title", label: "Signal & evidence", sortable: true },
            { key: "driver", label: "Demand driver" },
            { key: "basis", label: "Basis" },
            { key: "confidence", label: "Confidence" },
            { key: "impact", label: "Commercial impact" },
            { key: "published", label: "Published", sortable: true },
            { key: "event", label: "Event date", sortable: true },
            { key: "researched", label: "Researched", sortable: true },
          ]}
          rows={rows}
          filters={[
            { key: "driver", label: "Driver", options: opts("driver") },
            { key: "basis", label: "Basis", options: opts("basis") },
            { key: "confidence", label: "Confidence", options: opts("confidence") },
            { key: "industry", label: "Industry", options: opts("industry") },
          ]}
          initialFilters={driver ? { driver: humanise(driver) } : undefined}
          initialSort={{ key: "researched", dir: "desc" }}
          empty="No demand signals yet. Run research from the Market Explorer."
        />
      </Card>
    </>
  );
}
