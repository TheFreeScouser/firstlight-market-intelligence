/**
 * Evidence integrity utilities (brief §24).
 *
 *  - Quote verification: an extract attributed to a source must actually
 *    appear in the retrieved text; otherwise it is rejected.
 *  - Evidence confidence: an explainable 0–100 score derived from the
 *    epistemic type, source reliability, freshness, volume and diversity of
 *    the evidence — separate from the opportunity score.
 *  - Freshness indicators.
 */

export type EvidenceType =
  | "verified_fact"
  | "reported_claim"
  | "ai_inference"
  | "financial_estimate"
  | "unverified_assumption"
  | "customer_validated";

export type Confidence = "high" | "medium" | "low";

export const EVIDENCE_TYPE_LABELS: Record<EvidenceType, string> = {
  verified_fact: "Verified fact",
  reported_claim: "Reported claim",
  ai_inference: "AI inference",
  financial_estimate: "Financial estimate",
  unverified_assumption: "Unverified assumption",
  customer_validated: "Customer-validated",
};

/** How much a single item of each type can contribute to confidence. */
export const EVIDENCE_TYPE_WEIGHT: Record<EvidenceType, number> = {
  customer_validated: 1.0,
  verified_fact: 0.9,
  reported_claim: 0.6,
  financial_estimate: 0.35,
  ai_inference: 0.25,
  unverified_assumption: 0.1,
};

const RELIABILITY_WEIGHT: Record<Confidence, number> = { high: 1, medium: 0.75, low: 0.5 };

/** Normalise text for robust (but still strict) substring matching. */
export function normaliseForMatch(text: string): string {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[‘’‛′]/g, "'")
    .replace(/[“”‟″]/g, '"')
    .replace(/[‐-―−]/g, "-")
    .replace(/ /g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Returns true when the quote appears verbatim (after whitespace/typography
 * normalisation) in the source text. Quotes containing an ellipsis are
 * split into fragments which must each appear, in order. Very short
 * quotes (< 12 chars) are rejected as unverifiable.
 */
export function verifyQuote(quote: string | null | undefined, sourceText: string | null | undefined): boolean {
  if (!quote || !sourceText) return false;
  const q = normaliseForMatch(quote).replace(/^["']+|["']+$/g, "");
  if (q.length < 12) return false;
  const text = normaliseForMatch(sourceText);
  const fragments = q
    .split(/\s*(?:\.\.\.|…|\[\.\.\.\])\s*/)
    .map((f) => f.trim())
    .filter(Boolean);
  if (fragments.length === 0) return false;
  let cursor = 0;
  for (const fragment of fragments) {
    if (fragment.length < 8 && fragments.length > 1) continue;
    const idx = text.indexOf(fragment, cursor);
    if (idx === -1) return false;
    cursor = idx + fragment.length;
  }
  return true;
}

export type FreshnessLabel = "fresh" | "recent" | "ageing" | "stale" | "unknown";

export interface Freshness {
  label: FreshnessLabel;
  ageDays: number | null;
}

export function freshness(date: string | Date | null | undefined, now: Date = new Date()): Freshness {
  if (!date) return { label: "unknown", ageDays: null };
  const d = typeof date === "string" ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return { label: "unknown", ageDays: null };
  const ageDays = Math.max(0, Math.floor((now.getTime() - d.getTime()) / 86_400_000));
  if (ageDays <= 90) return { label: "fresh", ageDays };
  if (ageDays <= 365) return { label: "recent", ageDays };
  if (ageDays <= 730) return { label: "ageing", ageDays };
  return { label: "stale", ageDays };
}

const FRESHNESS_WEIGHT: Record<FreshnessLabel, number> = {
  fresh: 1,
  recent: 0.85,
  ageing: 0.65,
  stale: 0.45,
  unknown: 0.6,
};

export interface EvidenceItemForConfidence {
  evidenceType: EvidenceType;
  reliability?: Confidence | null;
  confidence?: Confidence | null;
  quoteVerified?: boolean;
  publishedAt?: string | Date | null;
  retrievedAt?: string | Date | null;
  domain?: string | null;
}

export interface EvidenceConfidenceResult {
  /** 0–100. */
  score: number;
  label: "high" | "medium" | "low" | "insufficient";
  components: {
    items: number;
    averageQuality: number;
    volumeFactor: number;
    distinctSources: number;
    diversityFactor: number;
    byType: Partial<Record<EvidenceType, number>>;
  };
  explanation: string[];
}

export function itemQuality(item: EvidenceItemForConfidence, now: Date = new Date()): number {
  const typeW = EVIDENCE_TYPE_WEIGHT[item.evidenceType] ?? 0.1;
  const relW = RELIABILITY_WEIGHT[item.reliability ?? "medium"];
  const confW = RELIABILITY_WEIGHT[item.confidence ?? "medium"];
  const fresh = FRESHNESS_WEIGHT[freshness(item.publishedAt ?? item.retrievedAt ?? null, now).label];
  // Source-derived facts/claims whose quote was not verified are heavily discounted.
  const sourceDerived = item.evidenceType === "verified_fact" || item.evidenceType === "reported_claim";
  const verifyW = sourceDerived && !item.quoteVerified ? 0.4 : 1;
  return typeW * relW * confW * fresh * verifyW;
}

export function evidenceConfidence(
  items: EvidenceItemForConfidence[],
  now: Date = new Date(),
): EvidenceConfidenceResult {
  const byType: Partial<Record<EvidenceType, number>> = {};
  for (const i of items) byType[i.evidenceType] = (byType[i.evidenceType] ?? 0) + 1;
  if (items.length === 0) {
    return {
      score: 0,
      label: "insufficient",
      components: { items: 0, averageQuality: 0, volumeFactor: 0, distinctSources: 0, diversityFactor: 0, byType },
      explanation: ["No evidence records are linked."],
    };
  }
  // Average of the best 12 items: a mass of weak items should not dilute strong ones,
  // nor should volume alone substitute for quality.
  const qualities = items.map((i) => itemQuality(i, now)).sort((a, b) => b - a).slice(0, 12);
  const averageQuality = qualities.reduce((s, q) => s + q, 0) / qualities.length;
  const volumeFactor = 1 - Math.exp(-items.length / 4);
  const distinctSources = new Set(items.map((i) => i.domain).filter(Boolean)).size;
  const diversityFactor = 0.5 + 0.5 * Math.min(1, distinctSources / 4);
  const score = Math.round(100 * averageQuality * volumeFactor * diversityFactor * 10) / 10;
  const label = score >= 55 ? "high" : score >= 30 ? "medium" : score >= 12 ? "low" : "insufficient";
  const explanation = [
    `${items.length} evidence record(s) from ${distinctSources} distinct source domain(s).`,
    `Average quality of strongest items: ${(averageQuality * 100).toFixed(0)}%.`,
    `Volume factor ${(volumeFactor * 100).toFixed(0)}%, diversity factor ${(diversityFactor * 100).toFixed(0)}%.`,
  ];
  const inferred = (byType.ai_inference ?? 0) + (byType.unverified_assumption ?? 0);
  if (inferred > items.length / 2) explanation.push("Most linked records are inference or assumption, not observed evidence.");
  if (!byType.customer_validated) explanation.push("No customer-validated evidence yet.");
  return {
    score,
    label,
    components: { items: items.length, averageQuality, volumeFactor, distinctSources, diversityFactor, byType },
    explanation,
  };
}

export const INSUFFICIENT_EVIDENCE = "Insufficient evidence";

/** Display helper: never show an invented value. */
export function orInsufficient<T>(value: T | null | undefined, format?: (v: T) => string): string {
  if (value === null || value === undefined || (typeof value === "string" && value.trim() === "")) {
    return INSUFFICIENT_EVIDENCE;
  }
  return format ? format(value) : String(value);
}

export function domainOf(url: string): string | null {
  try {
    return new URL(url).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return null;
  }
}
