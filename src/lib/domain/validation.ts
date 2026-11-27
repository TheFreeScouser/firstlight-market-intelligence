/**
 * Customer validation pipeline and gates (brief §15).
 * Gates are configurable starting hypotheses, not universal requirements.
 */

export const VALIDATION_STAGES = [
  "discovered",
  "researched",
  "shortlisted",
  "customer_discovery",
  "commercial_proposal",
  "paid_pilot",
  "validated",
  "productised",
  "scaling",
] as const;

export type ValidationStage = (typeof VALIDATION_STAGES)[number] | "rejected";

export const STAGE_LABELS: Record<ValidationStage, string> = {
  discovered: "Discovered",
  researched: "Researched",
  shortlisted: "Shortlisted",
  customer_discovery: "Customer discovery",
  commercial_proposal: "Commercial proposal",
  paid_pilot: "Paid pilot",
  validated: "Validated",
  productised: "Productised",
  scaling: "Scaling",
  rejected: "Rejected",
};

export interface ValidationGatesConfig {
  minDiscoveryConversations: number;
  minProblemConfirmations: number;
  minWillingToPay: number;
  minPaidPilots: number;
  minDeliveryMarginPct: number;
}

export const DEFAULT_GATES: ValidationGatesConfig = {
  minDiscoveryConversations: 10,
  minProblemConfirmations: 5,
  minWillingToPay: 3,
  minPaidPilots: 1,
  minDeliveryMarginPct: 50,
};

export interface InterviewLike {
  organisation_name: string;
  is_relevant: boolean;
  problem_confirmed: boolean | null;
  willingness_to_pay: "unknown" | "none" | "verbal_interest" | "strong_interest" | "committed";
}

export interface ProposalLike {
  customer_name: string;
  status: "draft" | "sent" | "accepted" | "rejected" | "expired";
  letter_of_intent: boolean;
  deposit_gbp: number | null;
}

export interface PilotLike {
  customer_name: string;
  fee_gbp: number;
  delivery_cost_gbp: number | null;
  status: "planned" | "active" | "completed" | "cancelled";
  outcome: "pending" | "successful" | "unsuccessful";
}

export interface GateResult {
  key: keyof ValidationGatesConfig;
  label: string;
  required: number;
  actual: number | null;
  passed: boolean;
  detail: string;
}

const orgKey = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");

export function evaluateGates(
  config: ValidationGatesConfig,
  interviews: InterviewLike[],
  proposals: ProposalLike[],
  pilots: PilotLike[],
): { gates: GateResult[]; allPassed: boolean } {
  const relevant = interviews.filter((i) => i.is_relevant);
  const confirmedOrgs = new Set(relevant.filter((i) => i.problem_confirmed === true).map((i) => orgKey(i.organisation_name)));

  // Genuine willingness to pay = demonstrated, not hypothetical: strong/committed
  // interview signals, accepted proposals, letters of intent or deposits.
  const wtpOrgs = new Set<string>();
  for (const i of relevant) {
    if (i.willingness_to_pay === "committed" || i.willingness_to_pay === "strong_interest") wtpOrgs.add(orgKey(i.organisation_name));
  }
  for (const p of proposals) {
    if (p.status === "accepted" || p.letter_of_intent || (p.deposit_gbp ?? 0) > 0) wtpOrgs.add(orgKey(p.customer_name));
  }

  const paidPilots = pilots.filter((p) => p.fee_gbp > 0 && (p.status === "active" || p.status === "completed"));
  const marginPilots = pilots.filter((p) => p.status === "completed" && p.fee_gbp > 0 && p.delivery_cost_gbp !== null);
  const margin =
    marginPilots.length > 0
      ? (marginPilots.reduce((s, p) => s + (p.fee_gbp - (p.delivery_cost_gbp ?? 0)), 0) /
          marginPilots.reduce((s, p) => s + p.fee_gbp, 0)) *
        100
      : null;

  const gates: GateResult[] = [
    {
      key: "minDiscoveryConversations",
      label: "Relevant customer discovery conversations",
      required: config.minDiscoveryConversations,
      actual: relevant.length,
      passed: relevant.length >= config.minDiscoveryConversations,
      detail: `${relevant.length} relevant conversation(s) recorded.`,
    },
    {
      key: "minProblemConfirmations",
      label: "Independent customers confirming the problem",
      required: config.minProblemConfirmations,
      actual: confirmedOrgs.size,
      passed: confirmedOrgs.size >= config.minProblemConfirmations,
      detail: `${confirmedOrgs.size} distinct organisation(s) confirmed the problem.`,
    },
    {
      key: "minWillingToPay",
      label: "Customers demonstrating genuine willingness to pay",
      required: config.minWillingToPay,
      actual: wtpOrgs.size,
      passed: wtpOrgs.size >= config.minWillingToPay,
      detail: `${wtpOrgs.size} organisation(s) with strong/committed intent, accepted proposals, LOIs or deposits. Verbal interest alone is not counted.`,
    },
    {
      key: "minPaidPilots",
      label: "Paid pilots",
      required: config.minPaidPilots,
      actual: paidPilots.length,
      passed: paidPilots.length >= config.minPaidPilots,
      detail: `${paidPilots.length} paid pilot(s) active or completed.`,
    },
    {
      key: "minDeliveryMarginPct",
      label: "Commercially viable delivery margin (%)",
      required: config.minDeliveryMarginPct,
      actual: margin === null ? null : Math.round(margin * 10) / 10,
      passed: margin !== null && margin >= config.minDeliveryMarginPct,
      detail:
        margin === null
          ? "Insufficient evidence: no completed pilot with recorded delivery cost."
          : `Margin across ${marginPilots.length} completed pilot(s).`,
    },
  ];
  return { gates, allPassed: gates.every((g) => g.passed) };
}

export interface StageTransitionCheck {
  allowed: boolean;
  requiresOverride: boolean;
  reasons: string[];
}

/**
 * Rules: "validated" requires all gates (or an explicit, recorded override);
 * "productised" requires validated + a blueprint; "scaling" requires productised.
 * A high numerical score is never sufficient on its own.
 */
export function checkStageTransition(
  from: ValidationStage,
  to: ValidationStage,
  ctx: { gatesPassed: boolean; hasBlueprint: boolean },
): StageTransitionCheck {
  const reasons: string[] = [];
  if (from === to) return { allowed: true, requiresOverride: false, reasons };
  if (to === "rejected") return { allowed: true, requiresOverride: false, reasons };
  const idx = (s: ValidationStage) => VALIDATION_STAGES.indexOf(s as (typeof VALIDATION_STAGES)[number]);
  const reachedValidated = from !== "rejected" && idx(from) >= idx("validated");
  if (to === "validated" && !ctx.gatesPassed) {
    reasons.push("Validation gates are not all met. Record the evidence, or override with a written justification.");
  }
  if (to === "productised") {
    if (!reachedValidated && !ctx.gatesPassed) reasons.push("Opportunity has not been validated.");
    if (!ctx.hasBlueprint) reasons.push("Create a product blueprint first.");
  }
  if (to === "scaling" && from !== "productised") reasons.push("Only productised opportunities can move to scaling.");
  const hardBlock = to === "productised" && !ctx.hasBlueprint;
  return { allowed: reasons.length === 0, requiresOverride: reasons.length > 0 && !hardBlock, reasons };
}

/**
 * Customer Development interview guide. Questions focus on past behaviour,
 * current spending and existing problems — never "would you buy…?".
 */
export function interviewQuestions(o: { targetCustomer: string; customerProblem: string; currentWorkaround?: string | null }) {
  const problem = o.customerProblem.replace(/\.$/, "");
  return [
    {
      section: "Context",
      questions: [
        "Walk me through how your team handles this today, step by step, the last time it happened.",
        "Who is involved, and roughly how many hours a week does it take across the team?",
        `How often does this come up — daily, weekly, at month-end?`,
      ],
    },
    {
      section: "The problem (past behaviour)",
      questions: [
        `Tell me about the last time "${problem}" caused a real issue. What happened next?`,
        "What did that cost you — in time, overtime, missed revenue, penalties or client complaints?",
        "Where does this rank against the other problems you are dealing with this quarter?",
      ],
    },
    {
      section: "Current solutions and spending",
      questions: [
        o.currentWorkaround
          ? `You mentioned ${o.currentWorkaround}. What do you pay for that today, including staff time?`
          : "What have you already tried to fix this? What did it cost?",
        "Have you looked at software, outsourcing or consultants for this? Why did you or didn't you buy?",
        "Is there a budget line this would come from? Who signs it off?",
      ],
    },
    {
      section: "Buying process",
      questions: [
        "When you last bought a service or tool like this, how did the decision get made?",
        "Who else would need to be involved, and what would they need to see?",
        "What would have to be true for you to fix this in the next three months?",
      ],
    },
    {
      section: "Commitment (end of call)",
      questions: [
        "Would you be willing to share a sample of the documents/data involved so I can scope this properly?",
        "If we scoped a small paid pilot, who would you want in the room to review it?",
        "Who else do you know who has this exact problem?",
      ],
    },
  ];
}
