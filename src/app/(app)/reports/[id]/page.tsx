import Link from "next/link";
import { notFound } from "next/navigation";
import { Download, Printer } from "lucide-react";
import { requireSession } from "@/lib/auth";
import { createUserClient } from "@/lib/supabase/server";
import { renderReportHtml } from "@/lib/reports/render-html";
import { REPORT_TYPES, type ReportContent } from "@/lib/reports/content";
import { Button, Card, CardContent, PageHeader } from "@/components/ui/primitives";
import { formatDate } from "@/lib/utils";

export default async function ReportPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const s = await requireSession();
  const supabase = await createUserClient();
  const { data: r } = await supabase.from("mi_research_reports").select("*").eq("id", id).eq("org_id", s.org.id).maybeSingle();
  if (!r) notFound();
  const content = r.content as unknown as ReportContent;
  const hasTables = content.sections?.some((x) => x.table && x.table.rows.length > 0);
  return (
    <>
      <PageHeader
        title={r.title}
        description={`${REPORT_TYPES[r.report_type as keyof typeof REPORT_TYPES]} · research date ${formatDate(r.research_date)}`}
        actions={
          <>
            <Button variant="outline" asChild><Link href={`/reports/${r.id}/print`} target="_blank"><Printer />PDF</Link></Button>
            <Button variant="outline" asChild><a href={`/api/reports/${r.id}/export?format=md`}><Download />Markdown</a></Button>
            {hasTables ? <Button variant="outline" asChild><a href={`/api/reports/${r.id}/export?format=csv`}><Download />CSV</a></Button> : null}
            <Button variant="outline" asChild><a href={`/api/reports/${r.id}/export?format=json`}><Download />JSON</a></Button>
          </>
        }
      />
      <Card>
        <CardContent className="prose-report mx-auto max-w-4xl px-6 py-6" dangerouslySetInnerHTML={{ __html: renderReportHtml(r.content_md) }} />
      </Card>
    </>
  );
}
