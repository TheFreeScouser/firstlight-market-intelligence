import Link from "next/link";
import type { Metadata } from "next";
import { ExportLink } from "@/components/common/export-link";
import { requireSession } from "@/lib/auth";
import { createUserClient } from "@/lib/supabase/server";
import { CLASSIFICATION_LABELS, type ScoreClassification } from "@/lib/domain/scoring";
import { STAGE_LABELS, type ValidationStage } from "@/lib/domain/validation";
import { Card, PageHeader } from "@/components/ui/primitives";
import { DataTable } from "@/components/common/data-table";
import { ClassificationBadge, ConfidenceMeter, ScoreValue, StageBadge, VerdictBadge } from "@/components/common/badges";
import { formatGbp } from "@/lib/utils";

export const metadata: Metadata = { title: "Opportunity Discovery" };

export default async function OpportunitiesPage() {
  const s = await requireSession();
  const supabase = await createUserClient();
  const { data: opps } = await supabase
    .from("mi_opportunities")
    .select("id, name, industry, geography, target_customer, ai_score, user_score, score_coverage, evidence_confidence, classification, validation_stage, red_team_verdict, suggested_build_price_gbp, suggested_retainer_gbp, annual_profit_potential_gbp, created_at")
    .eq("org_id", s.org.id)
    .eq("archived", false)
    .order("created_at", { ascending: false });
  const rows = (opps ?? []).map((o) => {
    const score = o.user_score ?? o.ai_score;
    return {
      id: o.id,
      search: `${o.name} ${o.industry ?? ""} ${o.target_customer}`,
      filters: {
        industry: o.industry ?? "Unspecified",
        classification: CLASSIFICATION_LABELS[(o.classification ?? "insufficient_evidence") as ScoreClassification],
        stage: STAGE_LABELS[o.validation_stage as ValidationStage],
      },
      sort: {
        name: o.name,
        score: score === null ? null : Number(score),
        confidence: o.evidence_confidence === null ? null : Number(o.evidence_confidence),
        profit: o.annual_profit_potential_gbp === null ? null : Number(o.annual_profit_potential_gbp),
        created: o.created_at,
      },
      cells: {
        name: (
          <div className="min-w-72">
            <Link href={`/opportunities/${o.id}`} className="font-medium hover:text-accent">{o.name}</Link>
            <div className="mt-0.5 line-clamp-1 text-xs text-muted">{o.target_customer}</div>
          </div>
        ),
        industry: <span className="text-xs text-muted">{o.industry ?? "—"}</span>,
        score: <ScoreValue score={score} coverage={o.score_coverage} />,
        classification: <ClassificationBadge value={o.classification} />,
        confidence: <ConfidenceMeter value={o.evidence_confidence} />,
        pricing: (
          <span className="text-xs tabular">
            {o.suggested_build_price_gbp ? formatGbp(o.suggested_build_price_gbp) : "—"}
            {o.suggested_retainer_gbp ? ` + ${formatGbp(o.suggested_retainer_gbp)}/mo` : ""}
          </span>
        ),
        profit: <span className="text-xs tabular">{o.annual_profit_potential_gbp ? formatGbp(o.annual_profit_potential_gbp, { compact: true }) : "—"}</span>,
        review: <VerdictBadge value={o.red_team_verdict} />,
        stage: <StageBadge stage={o.validation_stage} />,
      },
    };
  });
  const uniq = (k: "industry" | "classification" | "stage") => [...new Set(rows.map((r) => r.filters[k]))].sort();
  return (
    <>
      <PageHeader
        title="Opportunity Discovery"
        description="Specific customer segments with expensive problems, combining demand and supplier evidence. Scores are estimates with evidential coverage shown; no opportunity is validated until customers confirm it."
        actions={<ExportLink href="/api/export/opportunities?format=csv">Export CSV</ExportLink>}
      />
      <Card>
        <DataTable
          columns={[
            { key: "name", label: "Opportunity", sortable: true },
            { key: "industry", label: "Industry" },
            { key: "score", label: "Score /100", sortable: true },
            { key: "classification", label: "Classification" },
            { key: "confidence", label: "Evidence conf.", sortable: true },
            { key: "pricing", label: "Suggested pricing" },
            { key: "profit", label: "Profit potential", sortable: true },
            { key: "review", label: "Critical review" },
            { key: "stage", label: "Validation" },
          ]}
          rows={rows}
          filters={[
            { key: "industry", label: "Industry", options: uniq("industry") },
            { key: "classification", label: "Classification", options: uniq("classification") },
            { key: "stage", label: "Stage", options: uniq("stage") },
          ]}
          initialSort={{ key: "score", dir: "desc" }}
          searchPlaceholder="Search opportunities…"
          empty={<span>No opportunities yet. <Link className="text-accent" href="/markets">Run market research</Link> to discover some.</span>}
        />
      </Card>
    </>
  );
}
