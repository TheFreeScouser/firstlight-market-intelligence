import { notFound } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { createUserClient } from "@/lib/supabase/server";
import { renderReportHtml } from "@/lib/reports/render-html";
import { PrintButton } from "./print-button";

export default async function PrintReport({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const s = await requireSession();
  const supabase = await createUserClient();
  const { data: r } = await supabase.from("mi_research_reports").select("title, content_md").eq("id", id).eq("org_id", s.org.id).maybeSingle();
  if (!r) notFound();
  return (
    <main className="mx-auto max-w-3xl px-8 py-8">
      <div className="no-print mb-6 flex items-center justify-between rounded border border-[#e6ddcb] bg-[#fbfaf7] px-4 py-2 text-sm">
        <span>Use your browser&apos;s “Save as PDF” destination to export this report.</span>
        <PrintButton />
      </div>
      <div className="mb-4 flex items-center gap-2 border-b border-[#e6ddcb] pb-3 text-xs uppercase tracking-[0.14em] text-[#6b604d]">
        FirstLight Market Intelligence · Confidential — internal use
      </div>
      <article className="prose-report text-[13px]" dangerouslySetInnerHTML={{ __html: renderReportHtml(r.content_md) }} />
    </main>
  );
}
