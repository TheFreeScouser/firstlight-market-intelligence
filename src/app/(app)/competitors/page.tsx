import Link from "next/link";
import type { Metadata } from "next";
import { ExternalLink } from "lucide-react";
import { ExportLink } from "@/components/common/export-link";
import { requireSession } from "@/lib/auth";
import { createUserClient } from "@/lib/supabase/server";
import { Badge, Card, CardContent, CardHeader, CardTitle, EmptyState, PageHeader } from "@/components/ui/primitives";
import { DataTable } from "@/components/common/data-table";
import { FreshnessBadge, SupplyBadge } from "@/components/common/badges";
import { formatDate, humanise, INSUFFICIENT } from "@/lib/utils";

export const metadata: Metadata = { title: "Competitor Intelligence" };

function Score({ label, v }: { label: string; v: number | string | null }) {
  return (
    <div className="flex items-center justify-between gap-2 text-xs">
      <span className="text-muted">{label}</span>
      <span className="tabular">{v === null ? <span className="text-muted">unknown</span> : `${Number(v).toFixed(1)}/10`}</span>
    </div>
  );
}

export default async function CompetitorsPage() {
  const s = await requireSession();
  const supabase = await createUserClient();
  const [{ data: competitors }, { data: assessments }] = await Promise.all([
    supabase.from("mi_competitors").select("*, mi_market_competitors(relevance, market_id, mi_markets(name))").eq("org_id", s.org.id).order("name"),
    supabase.from("mi_competitor_assessments").select("*, mi_markets(id, name)").eq("org_id", s.org.id).order("created_at", { ascending: false }),
  ]);
  const latest = new Map<string, NonNullable<typeof assessments>[number]>();
  for (const a of assessments ?? []) if (!latest.has(a.market_id)) latest.set(a.market_id, a);
  const rows = (competitors ?? []).map((c) => {
    const links = (c.mi_market_competitors as unknown as { relevance: number | null; market_id: string; mi_markets: { name: string } | null }[]) ?? [];
    const maxRel = links.reduce<number | null>((m, l) => (l.relevance === null ? m : Math.max(m ?? 0, Number(l.relevance))), null);
    return {
      id: c.id,
      search: `${c.name} ${c.offering ?? ""} ${c.target_industries.join(" ")}`,
      filters: { type: humanise(c.competitor_type), market: links[0]?.mi_markets?.name ?? "—" },
      sort: { name: c.name, relevance: maxRel, verified: c.last_verified_at },
      cells: {
        name: (
          <div className="min-w-56">
            <div className="font-medium">{c.name}</div>
            {c.website ? <a href={c.website} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex items-center gap-1 text-xs text-accent"><ExternalLink className="size-3" />{c.domain}</a> : null}
            <div className="mt-1 flex flex-wrap gap-1">{links.map((l) => <Link key={l.market_id} href={`/markets/${l.market_id}`}><Badge tone="neutral">{l.mi_markets?.name}</Badge></Link>)}</div>
          </div>
        ),
        type: <Badge tone="info">{humanise(c.competitor_type)}</Badge>,
        offering: <div className="max-w-sm text-xs">{c.offering ?? <span className="text-muted">{INSUFFICIENT}</span>}{c.target_industries.length ? <div className="mt-0.5 text-muted">Targets: {c.target_industries.join(", ")}</div> : null}</div>,
        pricing: <span className="text-xs">{c.pricing ?? <span className="text-muted">Not publicly available</span>}</span>,
        coverage: <span className="text-xs">{c.geographic_coverage ?? "—"}</span>,
        sw: (
          <div className="max-w-xs text-xs">
            {c.strengths.length ? <div><span className="text-positive">+</span> {c.strengths.join("; ")}</div> : null}
            {c.weaknesses.length ? <div><span className="text-negative">−</span> {c.weaknesses.join("; ")}</div> : null}
            {c.delivery_evidence ? <div className="text-muted">Delivery evidence: {c.delivery_evidence}</div> : null}
            {c.review_summary ? <div className="text-muted">Reviews: {c.review_summary}</div> : null}
          </div>
        ),
        relevance: <span className="text-xs tabular">{maxRel === null ? "—" : `${maxRel}/10`}</span>,
        verified: <div className="flex flex-col items-start gap-1 text-xs">{formatDate(c.last_verified_at)}<FreshnessBadge date={c.last_verified_at} /></div>,
      },
    };
  });
  return (
    <>
      <PageHeader
        title="Competitor Intelligence"
        description="Suppliers recorded only where evidence supports them. Supply assessments use observable evidence; not finding a competitor never means none exist."
        actions={<ExportLink href="/api/export/competitors?format=csv">Export CSV</ExportLink>}
      />
      <div className="mb-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {[...latest.values()].length === 0 ? <div className="md:col-span-3"><EmptyState title="No supply-gap assessments yet">Research a market to assess its supply.</EmptyState></div> : null}
        {[...latest.values()].map((a) => {
          const m = a.mi_markets as unknown as { id: string; name: string };
          return (
            <Card key={a.id}>
              <CardHeader>
                <div className="min-w-0"><CardTitle className="truncate"><Link href={`/markets/${m.id}`} className="hover:text-accent">{m.name}</Link></CardTitle><p className="text-[11px] text-muted">{formatDate(a.created_at)} · {a.suppliers_identified} supplier(s) with evidence</p></div>
                <SupplyBadge value={a.classification} />
              </CardHeader>
              <CardContent className="flex flex-col gap-1">
                <p className="mb-1 text-xs">{a.rationale}</p>
                <Score label="Relevance" v={a.relevance_score} />
                <Score label="Specialisation" v={a.specialisation_score} />
                <Score label="Customer satisfaction" v={a.satisfaction_score} />
                <Score label="Accessibility" v={a.accessibility_score} />
                <Score label="Pricing transparency" v={a.pricing_transparency_score} />
                <Score label="Evidence of delivery" v={a.delivery_evidence_score} />
                {a.unmet_requirements.length ? <div className="mt-1 text-xs"><span className="font-medium">Unmet requirements:</span> {a.unmet_requirements.join("; ")}</div> : null}
                {a.caveats.length ? <ul className="mt-1 list-disc pl-4 text-[11px] text-muted">{a.caveats.map((c, i) => <li key={i}>{c}</li>)}</ul> : null}
              </CardContent>
            </Card>
          );
        })}
      </div>
      <Card>
        <CardHeader><CardTitle>Supplier register</CardTitle></CardHeader>
        <DataTable
          columns={[
            { key: "name", label: "Supplier", sortable: true },
            { key: "type", label: "Type" },
            { key: "offering", label: "Offering" },
            { key: "pricing", label: "Pricing" },
            { key: "coverage", label: "Coverage" },
            { key: "sw", label: "Strengths / weaknesses" },
            { key: "relevance", label: "Relevance", sortable: true },
            { key: "verified", label: "Last verified", sortable: true },
          ]}
          rows={rows}
          filters={[
            { key: "type", label: "Type", options: [...new Set(rows.map((r) => r.filters.type))].sort() },
            { key: "market", label: "Market", options: [...new Set(rows.map((r) => r.filters.market))].sort() },
          ]}
          initialSort={{ key: "relevance", dir: "desc" }}
          empty="No suppliers recorded yet."
        />
      </Card>
    </>
  );
}
