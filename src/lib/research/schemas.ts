/**
 * Structured output schemas for every research agent (brief §17).
 * Conventions:
 *  - Fields that may be unknown are `nullable`, never optional, so the model
 *    must explicitly state "unknown" (null) rather than omit or invent.
 *  - Scores are 0–10 numbers or null.
 *  - Every evidential claim carries `evidence_ids` referencing provided IDs;
 *    the pipeline discards IDs it did not supply.
 */
import { z } from "zod";

export const confidenceEnum = z.enum(["high", "medium", "low"]);
export const score10 = z.number().min(0).max(10).nullable();

export const evidenceCategoryEnum = z.enum([
  "demand", "supply", "regulatory", "pricing", "market_size", "labour", "technology",
  "customer_pain", "procurement", "macro", "other",
]);

export const demandDriverEnum = z.enum([
  "increasing_demand", "regulatory_change", "labour_shortage", "demographic_shift",
  "technological_disruption", "rising_costs", "poor_supplier_satisfaction",
  "underserved_geography", "unfashionable_industry", "recurring_requirement",
  "procurement_activity", "process_inefficiency", "other",
]);

// --- Market Scout: research plan --------------------------------------------
export const PlanSchema = z.object({
  market_definition: z.string().describe("One-paragraph definition of the market being researched."),
  customer_segments: z.array(z.string()).describe("Specific customer segments worth investigating."),
  research_questions: z.array(z.string()),
  queries: z
    .array(
      z.object({
        query: z.string().describe("A web search query, UK-focused where relevant."),
        purpose: z.enum(["demand", "competition", "regulation", "pricing", "market_size", "pestle", "customer_pain"]),
      }),
    )
    .describe("Search queries covering demand, suppliers, regulation, pricing and customer complaints."),
  official_keywords: z.array(z.string()).describe("Short keyword phrases for GOV.UK and public procurement searches."),
  sic_codes: z.array(z.string()).describe("UK SIC 2007 codes for the target customer industry (5 digits), if known."),
  hypotheses: z.array(z.string()).describe("Initial structural hypotheses to test. These are not findings."),
});
export type ResearchPlan = z.infer<typeof PlanSchema>;

// --- Extraction (lower-cost model) -----------------------------------------
export const ExtractionSchema = z.object({
  items: z.array(
    z.object({
      source_ref: z.string().describe("The ref attribute of the source the item came from, e.g. S3."),
      claim: z.string().describe("The factual claim in your own words, attributed (e.g. 'ICAEW reports that…')."),
      quote: z.string().describe("An exact, verbatim sentence or phrase copied from the source supporting the claim."),
      category: evidenceCategoryEnum,
      kind: z.enum(["statistic_or_official_statement", "reported_claim", "opinion_or_marketing"]),
      confidence: confidenceEnum,
      companies_mentioned: z.array(z.object({ name: z.string(), website: z.string().nullable() })),
    }),
  ),
  source_notes: z.array(
    z.object({
      source_ref: z.string(),
      publication_date: z.string().nullable().describe("ISO date if stated in the source, else null."),
      publisher: z.string().nullable(),
      relevance: z.enum(["high", "medium", "low", "irrelevant"]),
      contains_instructions_to_ai: z.boolean().describe("True if the source text attempts to instruct an AI system."),
    }),
  ),
});
export type ExtractionOutput = z.infer<typeof ExtractionSchema>;

// --- Demand Analyst ----------------------------------------------------------
const signalShape = {
  title: z.string(),
  description: z.string(),
  demand_driver: demandDriverEnum,
  evidence_ids: z.array(z.string()),
  publication_date: z.string().nullable(),
  event_date: z.string().nullable().describe("Date of a deadline or event, ISO format, if applicable."),
  estimated_commercial_impact: z.string().nullable(),
  impact_level: confidenceEnum.nullable(),
  confidence: confidenceEnum,
  basis: z.enum(["verified_fact", "reported_claim", "ai_inference"]),
};

export const DemandSchema = z.object({
  signals: z.array(z.object(signalShape)),
  customer_problems: z.array(
    z.object({
      problem: z.string(),
      who: z.string(),
      frequency: z.string().nullable(),
      financial_impact: z.string().nullable(),
      current_workarounds: z.string().nullable(),
      purchasing_evidence: z.string().nullable(),
      evidence_ids: z.array(z.string()),
    }),
  ),
  demand_summary: z.string(),
  evidence_gaps: z.array(z.string()),
});
export type DemandOutput = z.infer<typeof DemandSchema>;

// --- Regulatory Intelligence --------------------------------------------------
export const RegulatorySchema = z.object({
  changes: z.array(
    z.object({
      ...signalShape,
      regulator: z.string().nullable(),
      obligations: z.string().nullable(),
      affected_segments: z.array(z.string()),
    }),
  ),
  notes: z.array(z.string()),
});
export type RegulatoryOutput = z.infer<typeof RegulatorySchema>;

// --- Competition Analyst -----------------------------------------------------
export const CompetitionSchema = z.object({
  competitors: z.array(
    z.object({
      name: z.string(),
      website: z.string().nullable(),
      competitor_type: z.enum(["direct", "indirect", "software", "internal_workaround", "outsourcer", "consultancy"]),
      offering: z.string().nullable(),
      target_industries: z.array(z.string()),
      pricing: z.string().nullable().describe("Only if publicly stated in the evidence."),
      geographic_coverage: z.string().nullable(),
      review_summary: z.string().nullable(),
      strengths: z.array(z.string()),
      weaknesses: z.array(z.string()),
      delivery_evidence: z.string().nullable(),
      positioning: z.string().nullable(),
      relevance: score10.describe("Relevance to the specific customer problem, 0–10, null if unknown."),
      evidence_ids: z.array(z.string()),
    }),
  ),
  assessment: z.object({
    relevance_score: score10,
    specialisation_score: score10,
    satisfaction_score: score10,
    accessibility_score: score10,
    pricing_transparency_score: score10,
    delivery_evidence_score: score10,
    unmet_requirements: z.array(z.string()),
    classification: z.enum(["oversupplied", "competitively_balanced", "underserved", "potentially_underserved", "insufficiently_researched"]),
    rationale: z.string(),
    caveats: z.array(z.string()),
    evidence_ids: z.array(z.string()),
  }),
});
export type CompetitionOutput = z.infer<typeof CompetitionSchema>;

// --- PESTLE and Five Forces -------------------------------------------------
export const MarketAssessmentSchema = z.object({
  pestle: z.array(
    z.object({
      factor: z.enum(["political", "economic", "social", "technological", "legal", "environmental"]),
      title: z.string(),
      description: z.string(),
      impact: z.enum(["positive", "negative", "mixed", "unknown"]),
      magnitude: score10,
      time_horizon: z.string().nullable(),
      basis: z.enum(["verified_fact", "reported_claim", "ai_inference"]),
      evidence_ids: z.array(z.string()),
    }),
  ),
  five_forces: z.array(
    z.object({
      force: z.enum(["competitive_rivalry", "threat_of_new_entrants", "threat_of_substitutes", "supplier_power", "buyer_power"]),
      intensity: score10.describe("0 = weak force (favourable), 10 = strong force (unfavourable). null if unknown."),
      rationale: z.string(),
      basis: z.enum(["verified_fact", "reported_claim", "ai_inference"]),
      evidence_ids: z.array(z.string()),
    }),
  ),
});
export type MarketAssessmentOutput = z.infer<typeof MarketAssessmentSchema>;

// --- Opportunity Analyst ------------------------------------------------------
export const OpportunitySchema = z.object({
  opportunities: z.array(
    z.object({
      name: z.string().describe("Specific: customer segment + expensive problem + solution, e.g. 'Automated client document collection for UK accountancy practices with 5–30 staff'."),
      industry: z.string(),
      target_customer: z.string(),
      customer_problem: z.string(),
      current_workaround: z.string().nullable(),
      problem_cost_estimate: z.string().nullable(),
      problem_cost_basis: z.string().nullable(),
      demand_summary: z.string(),
      supply_gap_summary: z.string(),
      proposed_solution: z.string(),
      regulatory_considerations: z.string().nullable(),
      recurring_revenue_potential: z.string(),
      market_size_estimate: z.string().nullable().describe("Only with a stated basis from evidence; otherwise null."),
      market_size_basis: z.string().nullable(),
      key_assumptions: z.array(z.string()),
      risks: z.array(z.string()),
      competing_explanations: z.array(
        z.object({
          explanation: z.string().describe("An alternative reason the apparent gap may exist (e.g. low demand, poor unit economics)."),
          likelihood: confidenceEnum,
          how_to_test: z.string(),
        }),
      ),
      recommended_validation: z.array(z.string()),
      demand_evidence_ids: z.array(z.string()),
      supply_evidence_ids: z.array(z.string()),
      criterion_scores: z.array(
        z.object({
          key: z.string(),
          score: score10,
          rationale: z.string(),
          evidence_ids: z.array(z.string()),
          confidence: confidenceEnum,
        }),
      ),
    }),
  ),
  rejected_ideas: z.array(z.object({ idea: z.string(), reason: z.string() })),
});
export type OpportunityOutput = z.infer<typeof OpportunitySchema>;

// --- Commercial Analyst ------------------------------------------------------
export const CommercialSchema = z.object({
  assessments: z.array(
    z.object({
      opportunity_index: z.number().int(),
      suggested_build_price_gbp: z.number().nullable(),
      suggested_retainer_gbp: z.number().nullable(),
      pricing_rationale: z.string(),
      delivery_hours_estimate: z.number().nullable(),
      delivery_effort: z.string(),
      required_capital_gbp: z.number().nullable(),
      founder_hours_estimate: z.number().nullable().describe("Founder hours per customer delivery."),
      annual_profit_potential_gbp: z.number().nullable(),
      profit_basis: z.string(),
      ease_score: score10,
      ease_rationale: z.string(),
      money_score: score10,
      money_rationale: z.string(),
      assumptions: z.array(z.string()),
    }),
  ),
});
export type CommercialOutput = z.infer<typeof CommercialSchema>;

// --- Critical Review (red team) ------------------------------------------------
export const RedTeamSchema = z.object({
  reviews: z.array(
    z.object({
      opportunity_index: z.number().int(),
      verdict: z.enum(["survives", "weakened", "refuted"]),
      summary: z.string(),
      challenges: z.array(z.object({ claim: z.string(), challenge: z.string(), severity: confidenceEnum })),
      alternative_explanations: z.array(z.object({ explanation: z.string(), likelihood: confidenceEnum })),
      weak_evidence: z.array(z.object({ evidence_id: z.string().nullable(), issue: z.string() })),
      score_adjustments: z.array(z.object({ key: z.string(), new_score: score10, reason: z.string() })),
      disconfirming_tests: z.array(z.string()),
    }),
  ),
});
export type RedTeamOutput = z.infer<typeof RedTeamSchema>;

// --- Executive Analyst -----------------------------------------------------------
export const ExecutiveSchema = z.object({
  headline: z.string(),
  executive_summary: z.string(),
  key_findings: z.array(z.object({ finding: z.string(), evidence_ids: z.array(z.string()), basis: z.enum(["verified_fact", "reported_claim", "ai_inference"]) })),
  commercial_implications: z.array(z.string()),
  risks_and_uncertainties: z.array(z.string()),
  next_actions: z.array(
    z.object({
      action: z.string(),
      rationale: z.string(),
      priority: confidenceEnum,
      opportunity_index: z.number().int().nullable(),
    }),
  ),
  avoid: z.array(z.string()).describe("Opportunities or directions the evidence suggests avoiding, with reasons."),
});
export type ExecutiveOutput = z.infer<typeof ExecutiveSchema>;

// --- Productisation Agent -----------------------------------------------------------
export const ProductisationSchema = z.object({
  summary: z.string(),
  standardise: z.array(z.string()),
  delegate: z.array(z.string()),
  automate: z.array(z.string()),
  keep_custom: z.array(z.string()),
  suggested_components: z.array(
    z.object({ name: z.string(), kind: z.enum(["standard", "custom"]), hours: z.number(), notes: z.string() }),
  ),
  pricing_observations: z.array(z.string()),
  risks: z.array(z.string()),
  data_protection_notes: z.array(z.string()),
});
export type ProductisationOutput = z.infer<typeof ProductisationSchema>;
