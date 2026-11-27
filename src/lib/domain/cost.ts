/**
 * AI research cost controls (brief §25): pricing, estimation, budget checks.
 */

export interface ModelPrice {
  /** USD per million input tokens. */
  input: number;
  /** USD per million output tokens. */
  output: number;
}

/**
 * Default list prices (USD / 1M tokens). Anthropic prices are current as of
 * Nov 2026. OpenAI and Gemini defaults are placeholders that MUST be checked
 * against the provider's pricing page; they can be overridden in Settings.
 */
export const DEFAULT_MODEL_PRICES: Record<string, ModelPrice> = {
  "claude-opus-5-5": { input: 4, output: 20 },
  "claude-sonnet-5-5": { input: 2, output: 10 },
  "claude-haiku-5-5": { input: 0.1, output: 0.5 },
  "gpt-5": { input: 1.25, output: 10 },
  "gpt-5-mini": { input: 0.25, output: 2 },
  "gemini-2.5-pro": { input: 1.25, output: 10 },
  "gemini-2.5-flash": { input: 0.3, output: 2.5 },
  // Offline test provider (automated tests only).
  "test-extraction": { input: 0.1, output: 0.5 },
  "test-synthesis": { input: 0.5, output: 2 },
};

/** Conservative fallback for unknown models so budgets are not silently bypassed. */
export const UNKNOWN_MODEL_PRICE: ModelPrice = { input: 10, output: 50 };

export function priceFor(model: string, overrides: Record<string, ModelPrice> = {}): { price: ModelPrice; known: boolean } {
  const p = overrides[model] ?? DEFAULT_MODEL_PRICES[model];
  return p ? { price: p, known: true } : { price: UNKNOWN_MODEL_PRICE, known: false };
}

export function usdToGbpRate(): number {
  const raw = Number(process.env.USD_TO_GBP);
  return Number.isFinite(raw) && raw > 0 ? raw : 0.79;
}

export function tokenCostGbp(
  model: string,
  inputTokens: number,
  outputTokens: number,
  overrides: Record<string, ModelPrice> = {},
  rate = usdToGbpRate(),
): number {
  const { price } = priceFor(model, overrides);
  const usd = (inputTokens / 1e6) * price.input + (outputTokens / 1e6) * price.output;
  return Math.round(usd * rate * 1e5) / 1e5;
}

/** Rough token estimate (≈4 characters per token for English). */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

export type ResearchDepth = "quick" | "standard" | "deep";

export interface DepthProfile {
  label: string;
  searchQueries: number;
  resultsPerQuery: number;
  sourcesToFetch: number;
  maxOpportunities: number;
  description: string;
}

export const DEPTH_PROFILES: Record<ResearchDepth, DepthProfile> = {
  quick: {
    label: "Quick Scan",
    searchQueries: 4,
    resultsPerQuery: 5,
    sourcesToFetch: 8,
    maxOpportunities: 3,
    description: "Fast directional read. Low cost; evidence will be thin.",
  },
  standard: {
    label: "Standard Research",
    searchQueries: 8,
    resultsPerQuery: 6,
    sourcesToFetch: 18,
    maxOpportunities: 5,
    description: "Balanced breadth and cost for most market questions.",
  },
  deep: {
    label: "Deep Research",
    searchQueries: 14,
    resultsPerQuery: 8,
    sourcesToFetch: 35,
    maxOpportunities: 8,
    description: "Broad evidence base with more competitor and regulatory coverage.",
  },
};

export interface ModelSelection {
  extraction: string;
  synthesis: string;
}

/**
 * Estimate a research job's AI cost before it runs. Token counts per step
 * are calibrated heuristics; actual cost is tracked per call and displayed
 * alongside the estimate.
 */
export function estimateResearchCostGbp(
  depth: ResearchDepth,
  models: ModelSelection,
  overrides: Record<string, ModelPrice> = {},
): { totalGbp: number; breakdown: { step: string; model: string; gbp: number }[] } {
  const p = DEPTH_PROFILES[depth];
  const steps: { step: string; model: string; input: number; output: number }[] = [
    { step: "plan", model: models.synthesis, input: 3_000, output: 2_500 },
    { step: "extract", model: models.extraction, input: p.sourcesToFetch * 7_000, output: p.sourcesToFetch * 1_200 },
    { step: "demand", model: models.synthesis, input: 6_000 + p.sourcesToFetch * 600, output: 4_000 },
    { step: "competition", model: models.synthesis, input: 6_000 + p.sourcesToFetch * 600, output: 4_000 },
    { step: "market_assessment", model: models.synthesis, input: 6_000 + p.sourcesToFetch * 500, output: 3_500 },
    { step: "opportunities", model: models.synthesis, input: 10_000 + p.sourcesToFetch * 400, output: 2_500 * p.maxOpportunities },
    { step: "commercial", model: models.synthesis, input: 4_000 + 1_500 * p.maxOpportunities, output: 900 * p.maxOpportunities },
    { step: "red_team", model: models.synthesis, input: 5_000 + 2_000 * p.maxOpportunities, output: 1_200 * p.maxOpportunities },
    { step: "executive", model: models.synthesis, input: 6_000, output: 2_500 },
  ];
  // Thinking models spend additional output tokens reasoning; allow 60% headroom.
  const breakdown = steps.map((s) => ({
    step: s.step,
    model: s.model,
    gbp: tokenCostGbp(s.model, s.input, Math.round(s.output * 1.6), overrides),
  }));
  const totalGbp = Math.round(breakdown.reduce((sum, b) => sum + b.gbp, 0) * 10000) / 10000;
  return { totalGbp, breakdown };
}

export interface BudgetLimits {
  dailyLimitGbp: number;
  monthlyLimitGbp: number;
  perJobDefaultGbp: number;
  approvalThresholdGbp: number;
}

export const DEFAULT_BUDGETS: BudgetLimits = {
  dailyLimitGbp: 10,
  monthlyLimitGbp: 75,
  perJobDefaultGbp: 3,
  approvalThresholdGbp: 2,
};

export interface BudgetCheckInput {
  nextCallEstimateGbp: number;
  jobSpentGbp: number;
  jobBudgetGbp: number;
  dailySpentGbp: number;
  monthlySpentGbp: number;
  limits: BudgetLimits;
}

export function checkBudget(b: BudgetCheckInput): { allowed: boolean; reason?: string } {
  const next = Math.max(0, b.nextCallEstimateGbp);
  if (b.jobSpentGbp + next > b.jobBudgetGbp) {
    return { allowed: false, reason: `Job budget of £${b.jobBudgetGbp.toFixed(2)} would be exceeded (spent £${b.jobSpentGbp.toFixed(2)}).` };
  }
  if (b.dailySpentGbp + next > b.limits.dailyLimitGbp) {
    return { allowed: false, reason: `Daily AI spend limit of £${b.limits.dailyLimitGbp.toFixed(2)} reached.` };
  }
  if (b.monthlySpentGbp + next > b.limits.monthlyLimitGbp) {
    return { allowed: false, reason: `Monthly AI spend limit of £${b.limits.monthlyLimitGbp.toFixed(2)} reached.` };
  }
  return { allowed: true };
}

export function requiresApproval(estimateGbp: number, limits: BudgetLimits): boolean {
  return estimateGbp > limits.approvalThresholdGbp;
}
