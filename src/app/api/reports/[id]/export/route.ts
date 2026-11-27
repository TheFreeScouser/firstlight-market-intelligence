import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/lib/auth";
import { createUserClient } from "@/lib/supabase/server";
import { toCsv, type ReportContent } from "@/lib/reports/content";

function slug(s: string) {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 80) || "report";
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const s = await getSession();
  if (!s?.org) return NextResponse.json({ error: "Unauthorised" }, { status: 401 });
  const { id } = await params;
  const supabase = await createUserClient();
  const { data: r } = await supabase.from("mi_research_reports").select("*").eq("id", id).eq("org_id", s.org.id).maybeSingle();
  if (!r) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const format = request.nextUrl.searchParams.get("format") ?? "md";
  const name = `${slug(r.title)}-${r.research_date}`;
  if (format === "md") {
    return new NextResponse(r.content_md, { headers: { "content-type": "text/markdown; charset=utf-8", "content-disposition": `attachment; filename="${name}.md"` } });
  }
  if (format === "json") {
    return new NextResponse(JSON.stringify(r.content, null, 2), { headers: { "content-type": "application/json", "content-disposition": `attachment; filename="${name}.json"` } });
  }
  if (format === "csv") {
    const c = r.content as unknown as ReportContent;
    const blocks: string[] = [];
    for (const sec of c.sections ?? []) {
      if (!sec.table || sec.table.rows.length === 0) continue;
      blocks.push(toCsv(["Section"], [[sec.heading]]), toCsv(sec.table.columns, sec.table.rows));
    }
    blocks.push(toCsv(["#", "Title", "URL", "Publisher", "Published", "Retrieved", "Evidence type", "Extract"], (c.citations ?? []).map((x) => [x.n, x.title, x.url, x.publisher, x.publishedAt, x.retrievedAt, x.evidenceType, x.extract])));
    return new NextResponse("﻿" + blocks.join("\r\n\r\n"), { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${name}.csv"` } });
  }
  return NextResponse.json({ error: "Unsupported format" }, { status: 400 });
}
