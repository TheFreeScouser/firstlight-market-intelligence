import { describe, expect, it } from "vitest";
import { blueprintEconomics } from "@/lib/domain/product";
import { DEFAULT_GATES, checkStageTransition, evaluateGates, interviewQuestions } from "@/lib/domain/validation";
import { bubbleSize, quadrantOf } from "@/lib/domain/matrix";
import {
  DEFAULT_BUDGETS,
  checkBudget,
  estimateResearchCostGbp,
  priceFor,
  requiresApproval,
  tokenCostGbp,
} from "@/lib/domain/cost";

describe("blueprintEconomics", () => {
  const base = {
    components: [
      { name: "Document intake", kind: "standard" as const, hours: 12 },
      { name: "Triage rules", kind: "standard" as const, hours: 8 },
      { name: "Client-specific integration", kind: "custom" as const, hours: 10 },
    ],
    buildPrice: 6500,
    monthlyRetainer: 650,
    operatingCostMonthly: 50,
    supportHoursMonthly: 3,
    founderSharePct: 100,
    contractorRate: 45,
    developmentCost: 10_000,
    founderWeeklyCapacityHours: 20,
  };

  it("computes reusability, margins and contribution per founder hour", () => {
    const e = blueprintEconomics(base);
    expect(e.totalHours).toBe(30);
    expect(e.reusablePctByHours).toBeCloseTo(66.67, 1);
    expect(e.reusablePctByCount).toBeCloseTo(66.67, 1);
    expect(e.buildGrossProfit).toBe(6450);
    expect(e.retainerMonthlyGrossProfit).toBe(600);
    expect(e.firstYearGrossProfitPerCustomer).toBe(6450 + 600 * 11);
    expect(e.firstYearFounderHoursPerCustomer).toBe(30 + 33);
    expect(e.contributionPerFounderHour).toBeCloseTo(13050 / 63, 1);
    expect(e.breakEvenCustomers).toBe(1);
    expect(e.annualRecurringRevenuePerCustomer).toBe(7800);
  });

  it("charges contractor hours and warns about bespoke-heavy products", () => {
    const e = blueprintEconomics({
      ...base,
      founderSharePct: 0,
      components: [{ name: "Bespoke", kind: "custom", hours: 100 }],
    });
    expect(e.buildDeliveryCost).toBe(100 * 45 + 50);
    expect(e.warnings.join(" ")).toMatch(/bespoke/);
  });
});

describe("validation gates", () => {
  const interview = (org: string, extra = {}) => ({
    organisation_name: org,
    is_relevant: true,
    problem_confirmed: true,
    willingness_to_pay: "verbal_interest" as const,
    ...extra,
  });

  it("counts independent organisations and ignores verbal interest for willingness to pay", () => {
    const interviews = [
      ...Array.from({ length: 10 }, (_, i) => interview(`Firm ${i % 6}`)),
      interview("Firm 0", { willingness_to_pay: "committed" }),
    ];
    const { gates } = evaluateGates(DEFAULT_GATES, interviews, [], []);
    const g = Object.fromEntries(gates.map((x) => [x.key, x]));
    expect(g.minDiscoveryConversations.actual).toBe(11);
    expect(g.minDiscoveryConversations.passed).toBe(true);
    expect(g.minProblemConfirmations.actual).toBe(6);
    expect(g.minWillingToPay.actual).toBe(1);
    expect(g.minWillingToPay.passed).toBe(false);
    expect(g.minPaidPilots.passed).toBe(false);
    expect(g.minDeliveryMarginPct.actual).toBeNull();
    expect(g.minDeliveryMarginPct.detail).toMatch(/Insufficient evidence/);
  });

  it("passes all gates with demonstrated payment evidence", () => {
    const interviews = Array.from({ length: 10 }, (_, i) => interview(`Firm ${i}`));
    const proposals = [
      { customer_name: "Firm 1", status: "accepted" as const, letter_of_intent: false, deposit_gbp: null },
      { customer_name: "Firm 2", status: "sent" as const, letter_of_intent: true, deposit_gbp: null },
      { customer_name: "Firm 3", status: "sent" as const, letter_of_intent: false, deposit_gbp: 500 },
    ];
    const pilots = [
      { customer_name: "Firm 1", fee_gbp: 4000, delivery_cost_gbp: 1200, status: "completed" as const, outcome: "successful" as const },
    ];
    const r = evaluateGates(DEFAULT_GATES, interviews, proposals, pilots);
    expect(r.allPassed).toBe(true);
  });

  it("does not allow validation from score alone", () => {
    const t = checkStageTransition("shortlisted", "validated", { gatesPassed: false, hasBlueprint: false });
    expect(t.allowed).toBe(false);
    expect(t.requiresOverride).toBe(true);
    expect(checkStageTransition("paid_pilot", "validated", { gatesPassed: true, hasBlueprint: false }).allowed).toBe(true);
    const prod = checkStageTransition("validated", "productised", { gatesPassed: true, hasBlueprint: false });
    expect(prod.allowed).toBe(false);
    expect(prod.requiresOverride).toBe(false);
    expect(checkStageTransition("validated", "scaling", { gatesPassed: true, hasBlueprint: true }).allowed).toBe(false);
    expect(checkStageTransition("discovered", "rejected", { gatesPassed: false, hasBlueprint: false }).allowed).toBe(true);
  });

  it("generates past-behaviour interview questions without hypotheticals", () => {
    const qs = interviewQuestions({ targetCustomer: "UK accountancy practices", customerProblem: "Chasing client documents." });
    const flat = qs.flatMap((s) => s.questions).join(" ");
    expect(flat).toMatch(/last time/);
    expect(flat).not.toMatch(/would you buy/i);
  });
});

describe("matrix", () => {
  it("assigns quadrants", () => {
    expect(quadrantOf(8, 8)).toBe("easy_high");
    expect(quadrantOf(2, 8)).toBe("hard_high");
    expect(quadrantOf(8, 2)).toBe("easy_low");
    expect(quadrantOf(2, 2)).toBe("hard_low");
  });
  it("scales bubbles by area", () => {
    expect(bubbleSize(null, 100)).toBe(8);
    expect(bubbleSize(100, 100)).toBe(40);
    expect(bubbleSize(25, 100)).toBe(24);
  });
});

describe("cost controls", () => {
  it("prices known models and falls back conservatively for unknown ones", () => {
    expect(priceFor("claude-opus-5-5").known).toBe(true);
    expect(priceFor("mystery-model").known).toBe(false);
    expect(tokenCostGbp("claude-opus-5-5", 1_000_000, 0, {}, 1)).toBe(4);
    expect(tokenCostGbp("claude-haiku-5-5", 1_000_000, 1_000_000, {}, 1)).toBe(0.6);
    expect(tokenCostGbp("x", 1_000_000, 0, { x: { input: 1, output: 1 } }, 1)).toBe(1);
  });

  it("estimates more cost for deeper research", () => {
    const models = { extraction: "claude-haiku-5-5", synthesis: "claude-opus-5-5" };
    const quick = estimateResearchCostGbp("quick", models).totalGbp;
    const deep = estimateResearchCostGbp("deep", models).totalGbp;
    expect(quick).toBeGreaterThan(0);
    expect(deep).toBeGreaterThan(quick);
  });

  it("blocks calls that would exceed job, daily or monthly budgets", () => {
    const base = { nextCallEstimateGbp: 0.1, jobSpentGbp: 0, jobBudgetGbp: 1, dailySpentGbp: 0, monthlySpentGbp: 0, limits: DEFAULT_BUDGETS };
    expect(checkBudget(base).allowed).toBe(true);
    expect(checkBudget({ ...base, jobSpentGbp: 0.95 }).allowed).toBe(false);
    expect(checkBudget({ ...base, dailySpentGbp: DEFAULT_BUDGETS.dailyLimitGbp }).reason).toMatch(/Daily/);
    expect(checkBudget({ ...base, monthlySpentGbp: DEFAULT_BUDGETS.monthlyLimitGbp }).reason).toMatch(/Monthly/);
    expect(requiresApproval(DEFAULT_BUDGETS.approvalThresholdGbp + 0.01, DEFAULT_BUDGETS)).toBe(true);
  });
});
