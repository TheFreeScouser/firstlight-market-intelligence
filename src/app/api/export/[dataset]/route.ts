import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/lib/auth";
import { createUserClient } from "@/lib/supabase/server";
import { toCsv } from "@/lib/reports/content";

export async function GET(request: NextRequest, { params }: { params: Promise<{ dataset: string }> }) {
  const s = await getSession();
  if (!s?.org) return NextResponse.json({ error: "Unauthorised" }, { status: 401 });
  const { dataset } = await params;
  const supabase = await createUserClient();
  let columns: string[] = [];
  let rows: (string | number | boolean | null)[][] = [];
  if (dataset === "opportunities") {
    const { data } = await supabase.from("mi_opportunities").select("*").eq("org_id", s.org.id).eq("archived", false);
    columns = ["id", "name", "industry", "geography", "target_customer", "customer_problem", "ai_score", "user_score", "score_coverage_pct", "evidence_confidence", "classification", "validation_stage", "red_team_verdict", "ease_score", "money_score", "suggested_build_price_gbp", "suggested_retainer_gbp", "annual_profit_potential_gbp", "created_at"];
    rows = (data ?? []).map((o) => [o.id, o.name, o.industry, o.geography, o.target_customer, o.customer_problem, o.ai_score, o.user_score, o.score_coverage, o.evidence_confidence, o.classification, o.validation_stage, o.red_team_verdict, o.ease_score, o.money_score, o.suggested_build_price_gbp, o.suggested_retainer_gbp, o.annual_profit_potential_gbp, o.created_at]);
  } else if (dataset === "signals") {
    const { data } = await supabase.from("mi_demand_signals").select("*").eq("org_id", s.org.id).order("research_timestamp", { ascending: false });
    columns = ["id", "title", "industry", "geography", "description", "demand_driver", "basis", "confidence", "impact_level", "estimated_commercial_impact", "publication_date", "event_date", "source_url", "evidence_extract", "research_timestamp"];
    rows = (data ?? []).map((x) => [x.id, x.title, x.industry, x.geography, x.description, x.demand_driver, x.basis, x.confidence, x.impact_level, x.estimated_commercial_impact, x.publication_date, x.event_date, x.source_url, x.evidence_extract, x.research_timestamp]);
  } else if (dataset === "competitors") {
    const { data } = await supabase.from("mi_competitors").select("*").eq("org_id", s.org.id);
    columns = ["id", "name", "website", "type", "target_industries", "offering", "pricing", "geographic_coverage", "review_summary", "strengths", "weaknesses", "delivery_evidence", "positioning", "last_verified_at"];
    rows = (data ?? []).map((c) => [c.id, c.name, c.website, c.competitor_type, c.target_industries.join("; "), c.offering, c.pricing, c.geographic_coverage, c.review_summary, c.strengths.join("; "), c.weaknesses.join("; "), c.delivery_evidence, c.positioning, c.last_verified_at]);
  } else if (dataset === "evidence") {
    const { data } = await supabase.from("mi_evidence").select("*, mi_research_sources(url, title, domain)").eq("org_id", s.org.id).order("created_at", { ascending: false }).limit(5000);
    columns = ["id", "claim", "extract", "quote_verified", "evidence_type", "category", "confidence", "source_url", "source_title", "published_at", "retrieved_at"];
    rows = (data ?? []).map((e) => {
      const src = e.mi_research_sources as unknown as { url: string; title: string | null } | null;
      return [e.id, e.claim, e.extract, e.quote_verified, e.evidence_type, e.category, e.confidence, src?.url ?? null, src?.title ?? null, e.published_at, e.retrieved_at];
    });
  } else {
    return NextResponse.json({ error: "Unknown dataset" }, { status: 404 });
  }
  if (request.nextUrl.searchParams.get("format") === "json") {
    return NextResponse.json(rows.map((r) => Object.fromEntries(columns.map((c, i) => [c, r[i]]))));
  }
  return new NextResponse("﻿" + toCsv(columns, rows), {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${dataset}-${new Date().toISOString().slice(0, 10)}.csv"` },
  });
}
