import { describe, expect, it } from "vitest";
import {
  DEFAULT_INPUTS,
  FIRSTLIGHT_CURRENT_MODEL,
  FIRSTLIGHT_TARGET_MODEL,
  applyScenario,
  compareModels,
  runFinancialModel,
  runScenarios,
  validateInputs,
  type FinancialInputs,
} from "@/lib/domain/financial";

const simple: FinancialInputs = {
  ...DEFAULT_INPUTS,
  clientsPerYear: 12,
  auditPrice: 1000,
  salesConversionRate: 1,
  averageBuildPrice: 5000,
  monthlyRetainer: 500,
  retainerConversionRate: 1,
  monthlyChurn: 0,
  customerAcquisitionCost: 0,
  deliveryHoursPerClient: 10,
  auditHours: 0,
  salesHoursPerClient: 0,
  supportHoursPerClientMonthly: 1,
  founderDeliveryShare: 1,
  contractorHourlyRate: 50,
  softwareCostsMonthly: 0,
  aiApiCostPerClientMonthly: 0,
  hostingCostPerClientMonthly: 0,
  initialInvestment: 0,
};

describe("runFinancialModel", () => {
  it("separates collected in-year recurring revenue from year-end ARR", () => {
    const r = runFinancialModel(simple);
    // One client per month; retainer starts the month after the build.
    // Months 2..12 bill 1..11 retained clients → 66 client-months × £500.
    expect(r.year1.collectedRecurringRevenue).toBe(33_000);
    // Going into month 13 there are 12 retained clients.
    expect(r.year1.yearEndMrr).toBe(6_000);
    expect(r.year1.yearEndArr).toBe(72_000);
    expect(r.year1.yearEndArr).not.toBe(r.year1.collectedRecurringRevenue);
  });

  it("computes revenue, and profit separately from revenue", () => {
    const r = runFinancialModel(simple);
    expect(r.year1.buildRevenue).toBe(60_000);
    expect(r.year1.auditRevenue).toBe(12_000);
    expect(r.year1.revenue).toBe(105_000);
    // No direct or operating costs, founder does all work: profit equals revenue only in this degenerate case.
    expect(r.year1.operatingProfit).toBe(105_000);
    const withCosts = runFinancialModel({ ...simple, founderDeliveryShare: 0, softwareCostsMonthly: 100 });
    expect(withCosts.year1.grossProfit).toBeLessThan(withCosts.year1.revenue);
    expect(withCosts.year1.operatingProfit).toBeLessThan(withCosts.year1.grossProfit);
  });

  it("computes founder hours and profit per founder hour", () => {
    const r = runFinancialModel(simple);
    // Builds: 12 × 10h = 120h; support: 66 client-months × 1h = 66h.
    expect(r.year1.founderHours).toBe(186);
    expect(r.year1.profitPerFounderHour).toBeCloseTo(105_000 / 186, 1);
  });

  it("applies churn", () => {
    const noChurn = runFinancialModel(simple);
    const churn = runFinancialModel({ ...simple, monthlyChurn: 0.1 });
    expect(churn.year1.yearEndArr).toBeLessThan(noChurn.year1.yearEndArr);
    expect(churn.unitEconomics.expectedRetainerLifetimeMonths).toBe(10);
  });

  it("calculates audits needed from sales conversion", () => {
    const r = runFinancialModel({ ...simple, salesConversionRate: 0.5 });
    expect(r.year1.auditRevenue).toBe(24_000);
  });

  it("finds break-even and payback for an initial investment", () => {
    const r = runFinancialModel({ ...simple, initialInvestment: 20_000 });
    expect(r.breakEvenMonth).not.toBeNull();
    expect(r.breakEvenMonth!).toBeGreaterThan(1);
    expect(r.paybackPeriodMonths).toBe(r.breakEvenMonth);
    const never = runFinancialModel({ ...simple, clientsPerYear: 0, initialInvestment: 5_000 });
    expect(never.breakEvenMonth).toBeNull();
    expect(never.warnings.join(" ")).toMatch(/not recovered/);
  });

  it("computes LTV and LTV:CAC", () => {
    const r = runFinancialModel({ ...simple, monthlyChurn: 0.05, customerAcquisitionCost: 1000 });
    // build GP 5000 + audit 1000 (founder does work: no direct cost) + 20 months × £500
    expect(r.unitEconomics.customerLifetimeValue).toBe(16_000);
    expect(r.unitEconomics.ltvToCac).toBe(16);
    expect(r.unitEconomics.cacPaybackMonths).toBe(0);
  });

  it("validates inputs", () => {
    expect(validateInputs(DEFAULT_INPUTS)).toEqual([]);
    expect(validateInputs({ ...DEFAULT_INPUTS, monthlyChurn: 2 })).not.toEqual([]);
    expect(validateInputs({ ...DEFAULT_INPUTS, clientsPerYear: -1 })).not.toEqual([]);
  });
});

describe("scenarios and model comparison", () => {
  it("orders conservative < expected < optimistic", () => {
    const s = runScenarios(DEFAULT_INPUTS);
    expect(s.conservative.year1.operatingProfit).toBeLessThan(s.expected.year1.operatingProfit);
    expect(s.expected.year1.operatingProfit).toBeLessThan(s.optimistic.year1.operatingProfit);
    expect(applyScenario(DEFAULT_INPUTS, "optimistic").retainerConversionRate).toBeLessThanOrEqual(1);
  });

  it("compares the current FirstLight model with the target productised model", () => {
    const c = compareModels(DEFAULT_INPUTS, FIRSTLIGHT_CURRENT_MODEL, { ...FIRSTLIGHT_TARGET_MODEL, clientsPerYear: 16 });
    expect(c.current.model.averageBuildPrice).toBe(3500);
    expect(c.current.model.monthlyRetainer).toBe(200);
    expect(c.target.model.averageBuildPrice).toBe(6500);
    expect(c.target.model.monthlyRetainer).toBe(650);
    expect(c.delta.revenue).toBeGreaterThan(0);
    expect(c.target.result.year1.yearEndArr).toBeGreaterThan(c.current.result.year1.yearEndArr);
  });
});
