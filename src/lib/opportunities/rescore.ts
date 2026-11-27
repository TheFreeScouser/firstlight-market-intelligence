/**
 * Recompute an opportunity's stored totals from its criterion scores and
 * linked evidence. Used by the pipeline, user score edits and scheduled
 * recalculation. Writes trigger the audit trail.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { classifyScore, computeWeightedScore, isMaterialChange, type ScoreThresholds } from "@/lib/domain/scoring";
import { evidenceConfidence, type Confidence, type EvidenceType } from "@/lib/domain/evidence";

type Client = SupabaseClient<Database>;

export async function loadCriteria(client: Client, orgId: string) {
  const { data } = await client
    .from("mi_scoring_criteria")
    .select("key, label, weight, active, description, sort_order, id")
    .eq("org_id", orgId)
    .order("sort_order");
  return (data ?? []).map((c) => ({ ...c, weight: Number(c.weight) }));
}

export async function loadOpportunityEvidence(client: Client, opportunityId: string) {
  const { data } = await client
    .from("mi_opportunity_evidence")
    .select("role, mi_evidence(id, claim, extract, evidence_type, confidence, quote_verified, published_at, retrieved_at, category, source_id, mi_research_sources(url, domain, title, reliability, source_type, published_at))")
    .eq("opportunity_id", opportunityId);
  return (data ?? [])
    .map((row) => ({ role: row.role, evidence: row.mi_evidence as unknown as EvidenceWithSource | null }))
    .filter((r): r is { role: string; evidence: EvidenceWithSource } => r.evidence !== null);
}

export interface EvidenceWithSource {
  id: string;
  claim: string;
  extract: string | null;
  evidence_type: EvidenceType;
  confidence: Confidence;
  quote_verified: boolean;
  published_at: string | null;
  retrieved_at: string | null;
  category: string;
  source_id: string | null;
  mi_research_sources: { url: string; domain: string; title: string | null; reliability: Confidence; source_type: string; published_at: string | null } | null;
}

export async function rescoreOpportunity(
  client: Client,
  orgId: string,
  opportunityId: string,
  thresholds: ScoreThresholds,
): Promise<{ before: number | null; after: number | null; aiTotal: number | null; coverage: number; classification: string; evidenceConfidence: number }> {
  const criteria = await loadCriteria(client, orgId);
  const { data: scores } = await client
    .from("mi_opportunity_scores")
    .select("criterion_key, ai_score, user_score")
    .eq("opportunity_id", opportunityId);
  const { data: opp } = await client.from("mi_opportunities").select("ai_score, user_score").eq("id", opportunityId).single();
  const input = (scores ?? []).map((s) => ({
    key: s.criterion_key,
    ai: s.ai_score === null ? null : Number(s.ai_score),
    user: s.user_score === null ? null : Number(s.user_score),
  }));
  const ai = computeWeightedScore(criteria, input, "ai");
  const effective = computeWeightedScore(criteria, input, "effective");
  const hasUser = input.some((s) => s.user !== null);

  const linked = await loadOpportunityEvidence(client, opportunityId);
  const conf = evidenceConfidence(
    linked.map(({ evidence: e }) => ({
      evidenceType: e.evidence_type,
      reliability: e.mi_research_sources?.reliability ?? null,
      confidence: e.confidence,
      quoteVerified: e.quote_verified,
      publishedAt: e.published_at ?? e.mi_research_sources?.published_at ?? null,
      retrievedAt: e.retrieved_at,
      domain: e.mi_research_sources?.domain ?? null,
    })),
  );
  const classification = classifyScore(effective.total, effective.coverage, thresholds);
  await client
    .from("mi_opportunities")
    .update({
      ai_score: ai.total,
      user_score: hasUser ? effective.total : null,
      score_coverage: effective.coverage,
      evidence_confidence: conf.score,
      classification,
    })
    .eq("id", opportunityId);
  const before = opp ? Number(opp.user_score ?? opp.ai_score ?? NaN) : NaN;
  return {
    before: Number.isNaN(before) ? null : before,
    after: effective.total,
    aiTotal: ai.total,
    coverage: effective.coverage,
    classification,
    evidenceConfidence: conf.score,
  };
}

export { isMaterialChange };
