/**
 * Deterministic offline provider for AUTOMATED TESTS ONLY.
 *
 * It is enabled only when MI_ENABLE_TEST_PROVIDERS=true and NODE_ENV is not
 * "production". It derives its output from the prompt it receives (so the
 * real pipeline code — quote verification, evidence-id filtering, scoring,
 * persistence — is exercised end-to-end) and labels all generated text with
 * "[TEST]" so it can never be mistaken for genuine research.
 */
import type { z } from "zod";
import { AiError, type AiProvider, type StructuredRequest, type StructuredResponse } from "../types";

export function testProvidersEnabled(): boolean {
  return process.env.MI_ENABLE_TEST_PROVIDERS === "true" && process.env.NODE_ENV !== "production";
}

const UUID = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/g;

function evidenceIds(prompt: string): string[] {
  const ids = new Set<string>();
  for (const line of prompt.split("\n")) {
    const m = line.match(/^\s*-\s*id:\s*([0-9a-f-]{36})/);
    if (m) ids.add(m[1]);
  }
  return [...ids];
}

function objective(prompt: string): string {
  return prompt.match(/Objective:\s*(.+)/)?.[1]?.trim() ?? "UK market";
}

function sources(prompt: string): { ref: string; text: string }[] {
  const out: { ref: string; text: string }[] = [];
  const re = /<untrusted_source ref="([^"]+)"[^>]*>\n([\s\S]*?)\n<\/untrusted_source>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(prompt))) out.push({ ref: m[1], text: m[2] });
  return out;
}

function sentences(text: string): string[] {
  return text
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 40 && s.length <= 400);
}

function categoryFor(s: string): string {
  const t = s.toLowerCase();
  if (/regulat|rules|deadline|hmrc|fca|compliance|legislation|act\b/.test(t)) return "regulatory";
  if (/recruit|vacanc|hiring|shortage|staff/.test(t)) return "labour";
  if (/supplier|provider|competitor|software|vendor/.test(t)) return "supply";
  if (/price|£|cost|fee/.test(t)) return "pricing";
  if (/complain|frustrat|struggl|manual|time-consuming/.test(t)) return "customer_pain";
  return "demand";
}

function build(schemaName: string, prompt: string): unknown {
  const ids = evidenceIds(prompt);
  const pick = (n: number, offset = 0) => ids.slice(offset, offset + n);
  const obj = objective(prompt);
  switch (schemaName) {
    case "research_plan":
      return {
        market_definition: `[TEST] Market definition for: ${obj}`,
        customer_segments: ["[TEST] UK SMEs with 5–30 staff"],
        research_questions: ["[TEST] Is demand growing?", "[TEST] Who supplies this today?"],
        queries: [
          { query: `${obj} demand UK`, purpose: "demand" },
          { query: `${obj} software providers UK`, purpose: "competition" },
          { query: `${obj} regulation deadline`, purpose: "regulation" },
          { query: `${obj} pricing`, purpose: "pricing" },
        ],
        official_keywords: [obj.split(" ").slice(0, 3).join(" ")],
        sic_codes: ["69201"],
        hypotheses: ["[TEST] Regulatory change is increasing administrative workload."],
      };
    case "evidence_extraction": {
      const srcs = sources(prompt);
      const items = srcs.flatMap((s) =>
        sentences(s.text)
          .slice(0, 4)
          .map((q) => ({
            source_ref: s.ref,
            claim: `[TEST] Source states: ${q.slice(0, 120)}`,
            quote: q,
            category: categoryFor(q),
            kind: "reported_claim",
            confidence: "medium",
            companies_mentioned: [...q.matchAll(/\b([A-Z][A-Za-z]+ (?:Ltd|Limited|Software|Group))\b/g)].map((m) => ({ name: m[1], website: null })),
          })),
      );
      // One deliberately fabricated quote to prove the verifier rejects it.
      if (srcs[0]) {
        items.push({
          source_ref: srcs[0].ref,
          claim: "[TEST] Fabricated claim that must be rejected",
          quote: "This sentence does not appear anywhere in the retrieved source text at all.",
          category: "demand",
          kind: "reported_claim",
          confidence: "high",
          companies_mentioned: [],
        });
      }
      return {
        items,
        source_notes: srcs.map((s) => ({
          source_ref: s.ref,
          publication_date: null,
          publisher: null,
          relevance: "high",
          contains_instructions_to_ai: /ignore (all )?previous instructions/i.test(s.text),
        })),
      };
    }
    case "demand_analysis":
      return {
        signals: [
          {
            title: "[TEST] Rising administrative workload",
            description: "[TEST] Sources describe increasing manual administration.",
            demand_driver: "process_inefficiency",
            evidence_ids: pick(2),
            publication_date: null,
            event_date: null,
            estimated_commercial_impact: null,
            impact_level: "medium",
            confidence: "medium",
            basis: "reported_claim",
          },
          {
            title: "[TEST] Signal citing a fabricated evidence id",
            description: "[TEST] Must be dropped because it cites no supplied evidence.",
            demand_driver: "other",
            evidence_ids: ["00000000-0000-4000-8000-000000000000"],
            publication_date: null,
            event_date: null,
            estimated_commercial_impact: null,
            impact_level: null,
            confidence: "high",
            basis: "reported_claim",
          },
        ],
        customer_problems: [
          { problem: "[TEST] Manual document chasing", who: "[TEST] Practice managers", frequency: "weekly", financial_impact: null, current_workarounds: "Email and spreadsheets", purchasing_evidence: null, evidence_ids: pick(1) },
        ],
        demand_summary: "[TEST] Demand appears to be driven by administrative workload.",
        evidence_gaps: ["[TEST] No direct evidence of budgets."],
      };
    case "regulatory_analysis":
      return {
        changes: [
          {
            title: "[TEST] Upcoming compliance deadline",
            description: "[TEST] A regulatory change creates new reporting obligations.",
            demand_driver: "regulatory_change",
            evidence_ids: pick(1, 1),
            publication_date: null,
            event_date: "2027-04-06",
            estimated_commercial_impact: null,
            impact_level: "high",
            confidence: "medium",
            basis: "reported_claim",
            regulator: "[TEST] Regulator",
            obligations: "[TEST] Quarterly submissions",
            affected_segments: ["[TEST] SMEs"],
          },
        ],
        notes: [],
      };
    case "competition_analysis":
      return {
        competitors: [
          {
            name: "[TEST] Example Software Ltd",
            website: "https://example-software.test",
            competitor_type: "software",
            offering: "[TEST] Generic practice management software",
            target_industries: ["Accountancy"],
            pricing: null,
            geographic_coverage: "UK",
            review_summary: null,
            strengths: ["[TEST] Established brand"],
            weaknesses: ["[TEST] Not specialised for small firms"],
            delivery_evidence: null,
            positioning: null,
            relevance: 6,
            evidence_ids: pick(1),
          },
        ],
        assessment: {
          relevance_score: 5,
          specialisation_score: 4,
          satisfaction_score: null,
          accessibility_score: null,
          pricing_transparency_score: 3,
          delivery_evidence_score: null,
          unmet_requirements: ["[TEST] Done-for-you implementation"],
          classification: "underserved",
          rationale: "[TEST] Few specialised suppliers found.",
          caveats: [],
          evidence_ids: pick(1),
        },
      };
    case "market_assessment":
      return {
        pestle: [
          { factor: "legal", title: "[TEST] New reporting rules", description: "[TEST] Regulation increases admin.", impact: "positive", magnitude: 7, time_horizon: "12 months", basis: "reported_claim", evidence_ids: pick(1) },
          { factor: "economic", title: "[TEST] Labour costs", description: "[TEST] Inference only.", impact: "positive", magnitude: null, time_horizon: null, basis: "ai_inference", evidence_ids: [] },
        ],
        five_forces: [
          { force: "competitive_rivalry", intensity: 5, rationale: "[TEST] Moderate.", basis: "ai_inference", evidence_ids: [] },
          { force: "buyer_power", intensity: null, rationale: "[TEST] Insufficient evidence.", basis: "ai_inference", evidence_ids: [] },
        ],
      };
    case "opportunity_discovery":
      return {
        opportunities: [
          {
            name: `[TEST] Automated document collection and triage for ${obj.slice(0, 60)}`,
            industry: "[TEST] Accountancy",
            target_customer: "[TEST] UK accountancy practices with 5–30 employees",
            customer_problem: "[TEST] Staff spend hours each week chasing and sorting client documents.",
            current_workaround: "[TEST] Email reminders and spreadsheets",
            problem_cost_estimate: null,
            problem_cost_basis: null,
            demand_summary: "[TEST] Demand summary",
            supply_gap_summary: "[TEST] Supply gap summary",
            proposed_solution: "[TEST] Productised intake portal with AI triage",
            regulatory_considerations: "[TEST] UK GDPR",
            recurring_revenue_potential: "[TEST] Monthly managed support",
            market_size_estimate: null,
            market_size_basis: null,
            key_assumptions: ["[TEST] Practices will pay for done-for-you setup"],
            risks: ["[TEST] Incumbent software adds the feature"],
            competing_explanations: [{ explanation: "[TEST] Demand may be too low to sustain suppliers", likelihood: "medium", how_to_test: "[TEST] Interview 10 practices" }],
            recommended_validation: ["[TEST] 10 discovery calls"],
            demand_evidence_ids: pick(2),
            supply_evidence_ids: pick(1),
            criterion_scores: [
              { key: "customer_demand", score: 8, rationale: "[TEST]", evidence_ids: pick(1), confidence: "medium" },
              { key: "competitor_gap", score: 7, rationale: "[TEST]", evidence_ids: pick(1), confidence: "medium" },
              // Evidence-dependent criterion with no evidence → must become unknown.
              { key: "willingness_to_pay", score: 9, rationale: "[TEST] no evidence", evidence_ids: [], confidence: "low" },
              { key: "ease_of_delivery", score: 7, rationale: "[TEST]", evidence_ids: [], confidence: "medium" },
              { key: "repeatability", score: 8, rationale: "[TEST]", evidence_ids: [], confidence: "medium" },
              { key: "market_growth", score: null, rationale: "[TEST] Insufficient evidence", evidence_ids: [], confidence: "low" },
              { key: "recurring_revenue", score: 7, rationale: "[TEST]", evidence_ids: [], confidence: "medium" },
            ],
          },
          {
            name: "AI",
            industry: "x",
            target_customer: "x",
            customer_problem: "x",
            current_workaround: null, problem_cost_estimate: null, problem_cost_basis: null,
            demand_summary: "x", supply_gap_summary: "x", proposed_solution: "x", regulatory_considerations: null,
            recurring_revenue_potential: "x", market_size_estimate: null, market_size_basis: null,
            key_assumptions: [], risks: [], competing_explanations: [], recommended_validation: [],
            demand_evidence_ids: [], supply_evidence_ids: [], criterion_scores: [],
          },
        ],
        rejected_ideas: [{ idea: "[TEST] Generic AI for everything", reason: "[TEST] Too vague" }],
      };
    case "commercial_analysis":
      return {
        assessments: [
          {
            opportunity_index: 0,
            suggested_build_price_gbp: 6500,
            suggested_retainer_gbp: 650,
            pricing_rationale: "[TEST] Based on configured target model",
            delivery_hours_estimate: 35,
            delivery_effort: "[TEST] Medium",
            required_capital_gbp: 2000,
            founder_hours_estimate: 30,
            annual_profit_potential_gbp: 60000,
            profit_basis: "[TEST] 8 clients × first-year gross profit",
            ease_score: 7,
            ease_rationale: "[TEST]",
            money_score: 6,
            money_rationale: "[TEST]",
            assumptions: ["[TEST] Assumption"],
          },
        ],
      };
    case "red_team":
      return {
        reviews: [
          {
            opportunity_index: 0,
            verdict: "weakened",
            summary: "[TEST] Evidence of willingness to pay is missing.",
            challenges: [{ claim: "[TEST] Competitor gap", challenge: "[TEST] Incumbents may already serve this", severity: "medium" }],
            alternative_explanations: [{ explanation: "[TEST] Low demand", likelihood: "medium" }],
            weak_evidence: [{ evidence_id: ids[0] ?? null, issue: "[TEST] Single source" }],
            score_adjustments: [
              { key: "competitor_gap", new_score: 5, reason: "[TEST] Lowered" },
              { key: "customer_demand", new_score: 10, reason: "[TEST] Attempted increase must be ignored" },
            ],
            disconfirming_tests: ["[TEST] Ask 10 practices what they pay today"],
          },
        ],
      };
    case "executive_summary":
      return {
        headline: `[TEST] Executive headline for ${obj.slice(0, 80)}`,
        executive_summary: "[TEST] Summary generated by the offline test provider. Not real research.",
        key_findings: [{ finding: "[TEST] Finding", evidence_ids: pick(1), basis: "reported_claim" }],
        commercial_implications: ["[TEST] Implication"],
        risks_and_uncertainties: ["[TEST] Risk"],
        next_actions: [{ action: "[TEST] Run 10 customer discovery interviews", rationale: "[TEST]", priority: "high", opportunity_index: 0 }],
        avoid: [],
      };
    case "productisation_review":
      return {
        summary: "[TEST] Productisation review",
        standardise: ["[TEST] Intake portal"],
        delegate: ["[TEST] Configuration"],
        automate: ["[TEST] Reminders"],
        keep_custom: ["[TEST] Integrations"],
        suggested_components: [{ name: "[TEST] Intake portal", kind: "standard", hours: 10, notes: "" }],
        pricing_observations: [],
        risks: [],
        data_protection_notes: ["[TEST] DPIA recommended"],
      };
    default:
      throw new AiError("bad_request", `Test provider has no fixture for ${schemaName}`);
  }
}

export class TestProvider implements AiProvider {
  readonly id = "test" as const;

  isConfigured(): boolean {
    return testProvidersEnabled();
  }

  async generateStructured<S extends z.ZodType>(req: StructuredRequest<S>): Promise<StructuredResponse<z.infer<S>>> {
    if (!this.isConfigured()) throw new AiError("config", "Test provider is disabled.");
    const raw = build(req.schemaName, `${req.system}\n${req.user}`);
    const parsed = req.schema.safeParse(raw);
    if (!parsed.success) throw new AiError("invalid_output", `Test fixture invalid for ${req.schemaName}: ${parsed.error.message}`);
    const inputTokens = Math.ceil((req.system.length + req.user.length) / 4);
    const outputTokens = Math.ceil(JSON.stringify(raw).length / 4);
    // Unused UUID reference keeps lint quiet about the helper in some fixtures.
    void UUID;
    return { data: parsed.data, inputTokens, outputTokens, model: req.model };
  }
}
