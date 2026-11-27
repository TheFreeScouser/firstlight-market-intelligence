import type { Metadata } from "next";
import { requireSession } from "@/lib/auth";
import { createUserClient } from "@/lib/supabase/server";
import { Notice, PageHeader } from "@/components/ui/primitives";
import { MatrixExplorer, type MatrixOpp } from "./matrix-explorer";

export const metadata: Metadata = { title: "Opportunity Matrix" };

export default async function MatrixPage() {
  const s = await requireSession();
  const supabase = await createUserClient();
  const { data } = await supabase
    .from("mi_opportunities")
    .select("id, name, industry, geography, ease_score, money_score, annual_profit_potential_gbp, suggested_build_price_gbp, suggested_retainer_gbp, required_capital_gbp, founder_hours_estimate, evidence_confidence, ai_score, user_score, validation_stage, classification")
    .eq("org_id", s.org.id)
    .eq("archived", false);
  const opps: MatrixOpp[] = (data ?? []).map((o) => ({
    id: o.id,
    name: o.name,
    industry: o.industry ?? "Unspecified",
    geography: o.geography,
    ease: o.ease_score === null ? null : Number(o.ease_score),
    money: o.money_score === null ? null : Number(o.money_score),
    profit: o.annual_profit_potential_gbp === null ? null : Number(o.annual_profit_potential_gbp),
    arr: o.suggested_retainer_gbp === null ? null : Number(o.suggested_retainer_gbp) * 12,
    build: o.suggested_build_price_gbp === null ? null : Number(o.suggested_build_price_gbp),
    capital: o.required_capital_gbp === null ? null : Number(o.required_capital_gbp),
    founderHours: o.founder_hours_estimate === null ? null : Number(o.founder_hours_estimate),
    confidence: o.evidence_confidence === null ? 0 : Number(o.evidence_confidence),
    score: (o.user_score ?? o.ai_score) === null ? null : Number(o.user_score ?? o.ai_score),
    stage: o.validation_stage,
  }));
  const unplaced = opps.filter((o) => o.ease === null || o.money === null).length;
  return (
    <>
      <PageHeader
        title="Easy vs Money Matrix"
        description="Each bubble is an opportunity positioned by estimated money-making potential (horizontal) and ease of execution (vertical). Click a bubble for its full intelligence report."
      />
      <Notice tone="warning" className="mb-4">Matrix positions are AI or user estimates, not independently proven market facts. Validate with customers before acting.{unplaced > 0 ? ` ${unplaced} opportunit${unplaced === 1 ? "y has" : "ies have"} insufficient evidence to position and ${unplaced === 1 ? "is" : "are"} not plotted.` : ""}</Notice>
      <MatrixExplorer opps={opps} />
    </>
  );
}
