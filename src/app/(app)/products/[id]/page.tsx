import Link from "next/link";
import { notFound } from "next/navigation";
import { requireSession, canWrite } from "@/lib/auth";
import { createUserClient } from "@/lib/supabase/server";
import type { BlueprintComponent } from "@/lib/domain/product";
import { Card, CardContent, CardHeader, CardTitle, PageHeader } from "@/components/ui/primitives";
import { GenerateReportButton } from "@/components/common/generate-report";
import { AutoRefresh } from "@/components/common/auto-refresh";
import { formatDate } from "@/lib/utils";
import { BlueprintEditor } from "./editor";

export const maxDuration = 60;

export default async function BlueprintPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const s = await requireSession();
  const supabase = await createUserClient();
  const { data: b } = await supabase.from("mi_product_blueprints").select("*, mi_opportunities(id, name)").eq("id", id).eq("org_id", s.org.id).maybeSingle();
  if (!b) notFound();
  const [{ data: versions }, { data: pendingJob }] = await Promise.all([
    supabase.from("mi_product_blueprints").select("id, version, change_note, created_at").eq("lineage_id", b.lineage_id).order("version", { ascending: false }),
    supabase.from("mi_research_jobs").select("id, status").eq("org_id", s.org.id).eq("kind", "productisation_review").contains("filters", { blueprint_id: b.id }).in("status", ["queued", "running", "awaiting_approval"]).limit(1).maybeSingle(),
  ]);
  const opp = b.mi_opportunities as unknown as { id: string; name: string } | null;
  const latestVersion = versions?.[0]?.version ?? b.version;
  return (
    <>
      <AutoRefresh active={Boolean(pendingJob && pendingJob.status !== "awaiting_approval")} intervalMs={4000} />
      <PageHeader
        title={`${b.name} · v${b.version}`}
        description={<>{opp ? <>From <Link className="text-accent" href={`/opportunities/${opp.id}`}>{opp.name}</Link> · </> : null}{b.version < latestVersion ? <span className="text-warning">Viewing an older version (latest v{latestVersion}). Saving creates v{latestVersion + 1}.</span> : `Created ${formatDate(b.created_at)}`}</>}
        actions={<GenerateReportButton type="productisation_proposal" blueprintId={b.id} label="Productisation proposal" />}
      />
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_260px]">
        <BlueprintEditor
          id={b.id}
          canWrite={canWrite(s.role)}
          reviewJob={pendingJob ?? null}
          initial={{
            name: b.name, target_customer: b.target_customer, problem: b.problem, value_proposition: b.value_proposition, standard_scope: b.standard_scope,
            deliverables: b.deliverables, technology: b.technology, integrations: b.integrations, deployment_process: b.deployment_process,
            components: (b.components as unknown as BlueprintComponent[]) ?? [],
            operating_cost_monthly_gbp: Number(b.operating_cost_monthly_gbp), development_cost_gbp: Number(b.development_cost_gbp),
            build_price_gbp: Number(b.build_price_gbp), monthly_retainer_gbp: Number(b.monthly_retainer_gbp), support_hours_monthly: Number(b.support_hours_monthly),
            founder_share_pct: Number(b.founder_share_pct), contractor_rate_gbp: Number(b.contractor_rate_gbp), founder_weekly_capacity_hours: Number(b.founder_weekly_capacity_hours),
            expected_customer_roi: b.expected_customer_roi, support_requirements: b.support_requirements, data_protection: b.data_protection,
            limitations: b.limitations, is_template: b.is_template, status: b.status as "draft" | "active" | "archived",
          }}
          review={b.productisation_review as never}
        />
        <Card className="self-start">
          <CardHeader><CardTitle>Version history</CardTitle></CardHeader>
          <CardContent className="flex flex-col gap-2">
            {(versions ?? []).map((v) => (
              <Link key={v.id} href={`/products/${v.id}`} className={`rounded px-2 py-1 text-xs hover:bg-surface-2 ${v.id === b.id ? "bg-accent-soft" : ""}`}>
                <div className="font-medium">v{v.version} · {formatDate(v.created_at)}</div>
                <div className="text-muted">{v.change_note}</div>
              </Link>
            ))}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
