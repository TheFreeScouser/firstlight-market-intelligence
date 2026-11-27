/**
 * Market Opportunity Index — configurable weighted scoring (brief §12).
 *
 * Integrity rules implemented here:
 *  - Each criterion is scored 0–10 or is `null` (unknown). Unknown is never
 *    converted to a number.
 *  - The headline total is computed over *known* criteria only and is always
 *    reported together with its weight coverage and the possible range
 *    (unknowns at 0 → unknowns at 10), so a partially-evidenced score cannot
 *    masquerade as a complete one.
 *  - Classification requires minimum coverage; below it the result is
 *    "insufficient_evidence" regardless of the number.
 *  - Classification never returns "validated": commercial validation is a
 *    separate status driven by customer evidence (see validation.ts).
 */

export interface ScoringCriterion {
  key: string;
  label: string;
  weight: number;
  active?: boolean;
}

export interface CriterionScoreInput {
  key: string;
  ai: number | null | undefined;
  user: number | null | undefined;
}

export interface ScoreThresholds {
  /** Total at or above which an opportunity is "High priority". */
  high: number;
  /** Total at or above which it is "Investigate further". */
  investigate: number;
  /** Total at or above which it is "Weak opportunity". Below = low priority. */
  weak: number;
  /** Minimum % of total weight that must be scored before classifying. */
  minCoverage: number;
}

export const DEFAULT_THRESHOLDS: ScoreThresholds = {
  high: 80,
  investigate: 65,
  weak: 50,
  minCoverage: 60,
};

export const DEFAULT_CRITERIA: ScoringCriterion[] = [
  { key: "customer_demand", label: "Customer demand", weight: 20 },
  { key: "competitor_gap", label: "Lack of competent competitors", weight: 20 },
  { key: "willingness_to_pay", label: "Customer willingness to pay", weight: 20 },
  { key: "ease_of_delivery", label: "Ease of solution delivery", weight: 15 },
  { key: "repeatability", label: "Repeatability", weight: 10 },
  { key: "market_growth", label: "Market growth", weight: 10 },
  { key: "recurring_revenue", label: "Recurring revenue potential", weight: 5 },
];

export type ScoreClassification =
  | "high_priority"
  | "investigate"
  | "weak"
  | "low_priority"
  | "insufficient_evidence";

export const CLASSIFICATION_LABELS: Record<ScoreClassification, string> = {
  high_priority: "High priority",
  investigate: "Investigate further",
  weak: "Weak opportunity",
  low_priority: "Low priority",
  insufficient_evidence: "Insufficient evidence",
};

export type ScoreBasis = "ai" | "effective";

export interface CriterionBreakdown {
  key: string;
  label: string;
  weight: number;
  /** Normalised weight as a fraction of all active weights (0–1). */
  share: number;
  score: number | null;
  source: "user" | "ai" | "unknown";
  /** Points contributed out of 100 (null when unknown). */
  contribution: number | null;
}

export interface WeightedScoreResult {
  /** Weighted total out of 100 over known criteria, or null if none known. */
  total: number | null;
  /** % of active weight that has a known score (0–100). */
  coverage: number;
  /** Lowest possible total if every unknown scored 0. */
  rangeLow: number | null;
  /** Highest possible total if every unknown scored 10. */
  rangeHigh: number | null;
  missing: string[];
  breakdown: CriterionBreakdown[];
}

export function isValidScore(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 10;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

/**
 * Compute the weighted score.
 * basis "ai" uses only AI-estimated scores; "effective" prefers the user's
 * adjusted score and falls back to the AI estimate per criterion.
 */
export function computeWeightedScore(
  criteria: ScoringCriterion[],
  scores: CriterionScoreInput[],
  basis: ScoreBasis = "effective",
): WeightedScoreResult {
  const active = criteria.filter((c) => c.active !== false && c.weight > 0);
  const totalWeight = active.reduce((sum, c) => sum + c.weight, 0);
  const byKey = new Map(scores.map((s) => [s.key, s]));

  let knownWeight = 0;
  let weightedSum = 0;
  const missing: string[] = [];
  const breakdown: CriterionBreakdown[] = active.map((c) => {
    const s = byKey.get(c.key);
    let score: number | null = null;
    let source: CriterionBreakdown["source"] = "unknown";
    if (basis === "effective" && s && isValidScore(s.user)) {
      score = s.user;
      source = "user";
    } else if (s && isValidScore(s.ai)) {
      score = s.ai;
      source = "ai";
    }
    const share = totalWeight > 0 ? c.weight / totalWeight : 0;
    if (score === null) {
      missing.push(c.key);
    } else {
      knownWeight += c.weight;
      weightedSum += c.weight * score;
    }
    return {
      key: c.key,
      label: c.label,
      weight: c.weight,
      share,
      score,
      source,
      contribution: score === null ? null : round1(share * score * 10),
    };
  });

  if (totalWeight === 0 || knownWeight === 0) {
    return { total: null, coverage: 0, rangeLow: null, rangeHigh: null, missing, breakdown };
  }

  const total = round1((weightedSum / knownWeight) * 10);
  const unknownWeight = totalWeight - knownWeight;
  const rangeLow = round1((weightedSum / totalWeight) * 10);
  const rangeHigh = round1(((weightedSum + unknownWeight * 10) / totalWeight) * 10);
  const coverage = round1((knownWeight / totalWeight) * 100);
  return { total, coverage, rangeLow, rangeHigh, missing, breakdown };
}

export function classifyScore(
  total: number | null,
  coverage: number,
  thresholds: ScoreThresholds = DEFAULT_THRESHOLDS,
): ScoreClassification {
  if (total === null || coverage < thresholds.minCoverage) return "insufficient_evidence";
  if (total >= thresholds.high) return "high_priority";
  if (total >= thresholds.investigate) return "investigate";
  if (total >= thresholds.weak) return "weak";
  return "low_priority";
}

export function validateThresholds(t: ScoreThresholds): string[] {
  const errors: string[] = [];
  for (const [k, v] of Object.entries(t)) {
    if (!Number.isFinite(v) || v < 0 || v > 100) errors.push(`${k} must be between 0 and 100`);
  }
  if (!(t.high > t.investigate && t.investigate > t.weak)) {
    errors.push("Thresholds must satisfy high > investigate > weak");
  }
  return errors;
}

export function validateCriteria(criteria: ScoringCriterion[]): string[] {
  const errors: string[] = [];
  const keys = new Set<string>();
  for (const c of criteria) {
    if (!/^[a-z0-9_]{2,48}$/.test(c.key)) errors.push(`Invalid criterion key "${c.key}"`);
    if (keys.has(c.key)) errors.push(`Duplicate criterion key "${c.key}"`);
    keys.add(c.key);
    if (!Number.isFinite(c.weight) || c.weight < 0 || c.weight > 100) {
      errors.push(`Weight for ${c.label} must be between 0 and 100`);
    }
  }
  const total = criteria.filter((c) => c.active !== false).reduce((s, c) => s + c.weight, 0);
  if (total <= 0) errors.push("At least one active criterion must have a positive weight");
  return errors;
}

/** Sum of active weights; the UI warns when this is not 100 (weights are normalised either way). */
export function totalWeight(criteria: ScoringCriterion[]): number {
  return criteria.filter((c) => c.active !== false).reduce((s, c) => s + c.weight, 0);
}

/** Has the total changed enough to raise a watchlist alert? */
export function isMaterialChange(before: number | null, after: number | null, threshold: number): boolean {
  if (before === null && after === null) return false;
  if (before === null || after === null) return true;
  return Math.abs(after - before) >= threshold;
}
