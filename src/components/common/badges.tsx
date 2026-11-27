import { Badge, type BadgeTone } from "@/components/ui/primitives";
import { EVIDENCE_TYPE_LABELS, freshness, type EvidenceType } from "@/lib/domain/evidence";
import { CLASSIFICATION_LABELS, type ScoreClassification } from "@/lib/domain/scoring";
import { STAGE_LABELS, type ValidationStage } from "@/lib/domain/validation";
import { cn, humanise } from "@/lib/utils";

const EVIDENCE_TONE: Record<EvidenceType, BadgeTone> = {
  verified_fact: "positive",
  customer_validated: "solid",
  reported_claim: "info",
  financial_estimate: "accent",
  ai_inference: "warning",
  unverified_assumption: "negative",
};

export function EvidenceTypeBadge({ type }: { type: string }) {
  const t = type as EvidenceType;
  return (
    <Badge tone={EVIDENCE_TONE[t] ?? "neutral"} title="Epistemic status of this claim">
      {EVIDENCE_TYPE_LABELS[t] ?? humanise(type)}
    </Badge>
  );
}

export function ConfidenceBadge({ level, label }: { level: string | null | undefined; label?: string }) {
  if (!level) return <Badge tone="neutral">{label ? `${label}: ` : ""}unknown</Badge>;
  const tone: BadgeTone = level === "high" ? "positive" : level === "medium" ? "info" : "warning";
  return <Badge tone={tone}>{label ? `${label}: ` : ""}{level}</Badge>;
}

export function FreshnessBadge({ date }: { date: string | null | undefined }) {
  const f = freshness(date ?? null);
  const tone: BadgeTone = f.label === "fresh" ? "positive" : f.label === "recent" ? "info" : f.label === "ageing" ? "warning" : f.label === "stale" ? "negative" : "neutral";
  return (
    <Badge tone={tone} title={f.ageDays !== null ? `${f.ageDays} days old` : "Publication date unknown"}>
      {f.label === "unknown" ? "date unknown" : f.label}
    </Badge>
  );
}

export function ClassificationBadge({ value }: { value: string | null | undefined }) {
  const c = (value ?? "insufficient_evidence") as ScoreClassification;
  const tone: BadgeTone = c === "high_priority" ? "positive" : c === "investigate" ? "info" : c === "weak" ? "warning" : c === "low_priority" ? "negative" : "neutral";
  return <Badge tone={tone}>{CLASSIFICATION_LABELS[c] ?? humanise(value)}</Badge>;
}

export function StageBadge({ stage }: { stage: string }) {
  const s = stage as ValidationStage;
  const tone: BadgeTone = ["validated", "productised", "scaling"].includes(s) ? "positive" : s === "rejected" ? "negative" : ["customer_discovery", "commercial_proposal", "paid_pilot"].includes(s) ? "accent" : "neutral";
  return <Badge tone={tone}>{STAGE_LABELS[s] ?? humanise(stage)}</Badge>;
}

export function SupplyBadge({ value }: { value: string | null | undefined }) {
  if (!value) return <Badge tone="neutral">Not assessed</Badge>;
  const tone: BadgeTone = value === "underserved" ? "positive" : value === "potentially_underserved" ? "info" : value === "oversupplied" ? "negative" : value === "competitively_balanced" ? "warning" : "neutral";
  return <Badge tone={tone}>{humanise(value)}</Badge>;
}

export function VerdictBadge({ value }: { value: string | null | undefined }) {
  if (!value) return <Badge tone="neutral">Not reviewed</Badge>;
  const tone: BadgeTone = value === "survives" ? "positive" : value === "weakened" ? "warning" : "negative";
  return <Badge tone={tone}>Red team: {value}</Badge>;
}

export function DemoBadge() {
  return <Badge tone="warning">DEMO DATA</Badge>;
}

/** Score out of 100 with coverage and range — never presented without its evidential coverage. */
export function ScoreValue({ score, coverage, className }: { score: number | string | null | undefined; coverage?: number | string | null; className?: string }) {
  if (score === null || score === undefined) {
    return <span className={cn("text-xs text-muted", className)}>Insufficient evidence</span>;
  }
  const n = Number(score);
  const cov = coverage === null || coverage === undefined ? null : Number(coverage);
  return (
    <span className={cn("inline-flex items-baseline gap-1 tabular", className)} title={cov !== null ? `${cov}% of criteria weight has evidence-backed scores` : undefined}>
      <span className="font-semibold">{n.toFixed(1)}</span>
      {cov !== null && cov < 100 ? <span className="text-[10px] text-muted">({cov.toFixed(0)}% cov.)</span> : null}
    </span>
  );
}

export function ConfidenceMeter({ value }: { value: number | string | null | undefined }) {
  const n = value === null || value === undefined ? 0 : Number(value);
  const tone = n >= 55 ? "bg-positive" : n >= 30 ? "bg-info" : n >= 12 ? "bg-warning" : "bg-negative";
  return (
    <span className="inline-flex items-center gap-1.5" title="Evidence confidence (separate from opportunity score)">
      <span className="h-1.5 w-12 overflow-hidden rounded-full bg-surface-2">
        <span className={cn("block h-full", tone)} style={{ width: `${Math.min(100, n)}%` }} />
      </span>
      <span className="text-xs tabular text-muted">{n.toFixed(0)}</span>
    </span>
  );
}
