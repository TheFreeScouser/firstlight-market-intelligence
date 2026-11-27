import Link from "next/link";
import type { Metadata } from "next";
import { requireSession, canWrite } from "@/lib/auth";
import { createUserClient } from "@/lib/supabase/server";
import { blueprintEconomics, type BlueprintComponent } from "@/lib/domain/product";
import { Badge, Button, Card, PageHeader } from "@/components/ui/primitives";
import { DataTable } from "@/components/common/data-table";
import { formatDate, formatGbp } from "@/lib/utils";

export const metadata: Metadata = { title: "Product Studio" };

export default async function ProductsPage() {
  const s = await requireSession();
  const supabase = await createUserClient();
  const { data } = await supabase.from("mi_product_blueprints").select("*, mi_opportunities(id, name, validation_stage)").eq("org_id", s.org.id).order("version", { ascending: false });
  const latest = new Map<string, NonNullable<typeof data>[number]>();
  const versions = new Map<string, number>();
  for (const b of data ?? []) {
    if (!latest.has(b.lineage_id)) latest.set(b.lineage_id, b);
    versions.set(b.lineage_id, (versions.get(b.lineage_id) ?? 0) + 1);
  }
  const rows = [...latest.values()].map((b) => {
    const e = blueprintEconomics({
      components: (b.components as unknown as BlueprintComponent[]) ?? [],
      buildPrice: Number(b.build_price_gbp), monthlyRetainer: Number(b.monthly_retainer_gbp), operatingCostMonthly: Number(b.operating_cost_monthly_gbp),
      supportHoursMonthly: Number(b.support_hours_monthly), founderSharePct: Number(b.founder_share_pct), contractorRate: Number(b.contractor_rate_gbp),
      developmentCost: Number(b.development_cost_gbp), founderWeeklyCapacityHours: Number(b.founder_weekly_capacity_hours),
    });
    const opp = b.mi_opportunities as unknown as { id: string; name: string; validation_stage: string } | null;
    return {
      id: b.id,
      search: `${b.name} ${b.target_customer}`,
      filters: { status: b.status, template: b.is_template ? "Template" : "Product" },
      sort: { name: b.name, reusable: e.reusablePctByHours, cph: e.contributionPerFounderHour, updated: b.created_at },
      cells: {
        name: <div><Link href={`/products/${b.id}`} className="font-medium hover:text-accent">{b.name}</Link> <span className="text-xs text-muted">v{b.version} · {versions.get(b.lineage_id)} version(s)</span>{b.is_template ? <Badge tone="accent" className="ml-1">Template</Badge> : null}<div className="text-xs text-muted">{b.target_customer}</div></div>,
        opp: opp ? <Link href={`/opportunities/${opp.id}`} className="text-xs text-accent">{opp.name.slice(0, 60)}</Link> : <span className="text-xs text-muted">—</span>,
        pricing: <span className="text-xs tabular">{formatGbp(b.build_price_gbp)} + {formatGbp(b.monthly_retainer_gbp)}/mo</span>,
        reusable: <span className="text-xs tabular">{e.reusablePctByHours === null ? "—" : `${e.reusablePctByHours}%`}</span>,
        margin: <span className="text-xs tabular">{e.buildGrossMarginPct === null ? "—" : `${e.buildGrossMarginPct}%`}</span>,
        cph: <span className="text-xs tabular">{e.contributionPerFounderHour === null ? "—" : formatGbp(e.contributionPerFounderHour)}</span>,
        status: <Badge tone={b.status === "active" ? "positive" : "neutral"}>{b.status}</Badge>,
        updated: <span className="text-xs text-muted">{formatDate(b.created_at)}</span>,
      },
    };
  });
  return (
    <>
      <PageHeader
        title="Product Studio"
        description="Turn validated opportunities into productised offers: ~80% standard, ~20% custom. Every save creates a new version; economics are estimates from your inputs."
        actions={canWrite(s.role) ? <Button variant="accent" asChild><Link href="/products/new">New blueprint</Link></Button> : null}
      />
      <Card>
        <DataTable
          columns={[
            { key: "name", label: "Product", sortable: true },
            { key: "opp", label: "Opportunity" },
            { key: "pricing", label: "Pricing" },
            { key: "reusable", label: "Reusable", sortable: true },
            { key: "margin", label: "Build margin" },
            { key: "cph", label: "£ / founder hr", sortable: true },
            { key: "status", label: "Status" },
            { key: "updated", label: "Latest version", sortable: true },
          ]}
          rows={rows}
          filters={[{ key: "status", label: "Status", options: ["draft", "active", "archived"] }, { key: "template", label: "Kind", options: ["Product", "Template"] }]}
          initialSort={{ key: "updated", dir: "desc" }}
          empty="No product blueprints yet. Create one from a validated opportunity."
        />
      </Card>
    </>
  );
}
