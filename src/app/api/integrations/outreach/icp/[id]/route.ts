import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/lib/auth";
import { createUserClient } from "@/lib/supabase/server";
import { buildIcp, icpToCsvRows } from "@/lib/integrations/outreach";
import { toCsv } from "@/lib/reports/content";
import { toJson } from "@/lib/json";

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const s = await getSession();
  if (!s?.org) return NextResponse.json({ error: "Unauthorised" }, { status: 401 });
  const { id } = await params;
  const supabase = await createUserClient();
  const icp = await buildIcp(supabase, s.org.id, id);
  if (!icp) return NextResponse.json({ error: "Not found" }, { status: 404 });
  await supabase.from("mi_icp_exports").insert({ org_id: s.org.id, opportunity_id: id, payload: toJson(icp), created_by: s.userId });
  const name = `icp-${id.slice(0, 8)}-${new Date().toISOString().slice(0, 10)}`;
  if (request.nextUrl.searchParams.get("format") === "csv") {
    return new NextResponse("﻿" + toCsv(["field", "value"], icpToCsvRows(icp)), { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${name}.csv"` } });
  }
  return new NextResponse(JSON.stringify(icp, null, 2), { headers: { "content-type": "application/json", "content-disposition": `attachment; filename="${name}.json"` } });
}
