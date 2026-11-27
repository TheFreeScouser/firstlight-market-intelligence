import Link from "next/link";
import type { Metadata } from "next";
import { requireSession } from "@/lib/auth";
import { createUserClient } from "@/lib/supabase/server";
import { REPORT_TYPES } from "@/lib/reports/content";
import { Card, CardContent, CardHeader, CardTitle, PageHeader } from "@/components/ui/primitives";
import { DataTable } from "@/components/common/data-table";
import { formatDate } from "@/lib/utils";
import { ReportGenerator } from "./generator";

export const metadata: Metadata = { title: "Research Reports" };

export default async function ReportsPage() {
  const s = await requireSession();
  const supabase = await createUserClient();
  const [{ data: reports }, { data: markets }, { data: opps }, { data: blueprints }] = await Promise.all([
    supabase.from("mi_research_reports").select("id, title, report_type, research_date, created_at").eq("org_id", s.org.id).order("created_at", { ascending: false }),
    supabase.from("mi_markets").select("id, name").eq("org_id", s.org.id).eq("archived", false).order("name"),
    supabase.from("mi_opportunities").select("id, name").eq("org_id", s.org.id).eq("archived", false).order("name"),
    supabase.from("mi_product_blueprints").select("id, name, version").eq("org_id", s.org.id).order("created_at", { ascending: false }),
  ]);
  return (
    <>
      <PageHeader title="Research Reports" description="Professional reports with executive summary, key findings, evidence citations, implications, risks, next actions and research date. Export to PDF, Markdown or CSV." />
      <div className="grid gap-4 xl:grid-cols-[360px_minmax(0,1fr)]">
        <Card className="self-start">
          <CardHeader><CardTitle>Generate a report</CardTitle></CardHeader>
          <CardContent>
            <ReportGenerator
              markets={markets ?? []}
              opportunities={opps ?? []}
              blueprints={(blueprints ?? []).map((b) => ({ id: b.id, name: `${b.name} (v${b.version})` }))}
            />
          </CardContent>
        </Card>
        <Card>
          <DataTable
            columns={[
              { key: "title", label: "Report", sortable: true },
              { key: "type", label: "Type" },
              { key: "date", label: "Research date", sortable: true },
              { key: "created", label: "Generated", sortable: true },
            ]}
            rows={(reports ?? []).map((r) => ({
              id: r.id,
              search: `${r.title} ${r.report_type}`,
              filters: { type: REPORT_TYPES[r.report_type as keyof typeof REPORT_TYPES] ?? r.report_type },
              sort: { title: r.title, date: r.research_date, created: r.created_at },
              cells: {
                title: <Link href={`/reports/${r.id}`} className="font-medium hover:text-accent">{r.title}</Link>,
                type: <span className="text-xs text-muted">{REPORT_TYPES[r.report_type as keyof typeof REPORT_TYPES]}</span>,
                date: <span className="text-xs">{formatDate(r.research_date)}</span>,
                created: <span className="text-xs text-muted">{formatDate(r.created_at, true)}</span>,
              },
            }))}
            filters={[{ key: "type", label: "Type", options: Object.values(REPORT_TYPES) }]}
            initialSort={{ key: "created", dir: "desc" }}
            empty="No reports yet. Reports are produced automatically by research jobs, or generate one here."
          />
        </Card>
      </div>
    </>
  );
}
