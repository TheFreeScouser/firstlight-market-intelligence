/**
 * Financial modelling (brief §16).
 *
 * A month-by-month simulation. Key definitions:
 *  - New build clients are won evenly through the year.
 *  - Each build client first buys an audit; audits needed = clients ÷ sales
 *    conversion (audit → build).
 *  - A share of build clients (retainer conversion) start a monthly retainer
 *    the month after their build; retained clients churn monthly.
 *  - "Collected recurring revenue" = retainer cash actually invoiced during
 *    the year. "Year-end ARR" = month-12 MRR × 12 (an annualised run-rate,
 *    not revenue received). These are reported separately.
 *  - Revenue is never reported as profit. Gross profit deducts direct
 *    delivery costs; operating profit before tax also deducts acquisition
 *    and fixed overheads. Founder time is not a cash cost; it is valued
 *    separately via the founder opportunity cost.
 */

export interface FinancialInputs {
  /** New build clients won per year. */
  clientsPerYear: number;
  auditPrice: number;
  /** Audit → build conversion (0–1). */
  salesConversionRate: number;
  averageBuildPrice: number;
  monthlyRetainer: number;
  /** Share of build clients who take the retainer (0–1). */
  retainerConversionRate: number;
  /** Monthly retainer churn (0–1). */
  monthlyChurn: number;
  /** Acquisition cost per won build client (marketing, sales tools, outreach). */
  customerAcquisitionCost: number;
  /** Delivery hours per build. */
  deliveryHoursPerClient: number;
  /** Hours to deliver one audit. */
  auditHours: number;
  /** Founder hours selling per won client (calls, proposals). */
  salesHoursPerClient: number;
  /** Monthly support hours per retained client. */
  supportHoursPerClientMonthly: number;
  /** Share of delivery and support hours performed by the founder (0–1). */
  founderDeliveryShare: number;
  /** Contractor cost per hour for non-founder hours. */
  contractorHourlyRate: number;
  /** What an hour of founder time is worth elsewhere. */
  founderHourlyOpportunityCost: number;
  /** Fixed software subscriptions per month. */
  softwareCostsMonthly: number;
  /** AI API cost per active client per month (builds and retained). */
  aiApiCostPerClientMonthly: number;
  /** Hosting cost per retained client per month. */
  hostingCostPerClientMonthly: number;
  /** One-off up-front investment. */
  initialInvestment: number;
}

export interface MonthResult {
  month: number;
  newClients: number;
  audits: number;
  retainedClients: number;
  auditRevenue: number;
  buildRevenue: number;
  recurringRevenue: number;
  revenue: number;
  directCosts: number;
  grossProfit: number;
  operatingCosts: number;
  operatingProfit: number;
  founderHours: number;
  cumulativeCash: number;
}

export interface FinancialResults {
  months: MonthResult[];
  year1: {
    revenue: number;
    monthlyRevenueAverage: number;
    auditRevenue: number;
    buildRevenue: number;
    collectedRecurringRevenue: number;
    grossProfit: number;
    grossMarginPct: number | null;
    operatingProfit: number;
    operatingMarginPct: number | null;
    founderHours: number;
    profitPerFounderHour: number | null;
    economicProfit: number;
    acquisitionSpend: number;
    yearEndMrr: number;
    yearEndArr: number;
    yearEndRetainedClients: number;
  };
  unitEconomics: {
    customerAcquisitionCost: number;
    customerLifetimeValue: number;
    ltvToCac: number | null;
    expectedRetainerLifetimeMonths: number | null;
    contributionPerClient: number;
    cacPaybackMonths: number | null;
  };
  breakEvenMonth: number | null;
  paybackPeriodMonths: number | null;
  breakEvenClientsPerYear: number | null;
  warnings: string[];
}

export const HORIZON_MONTHS = 36;
const MAX_LIFETIME_MONTHS = 60;

export const DEFAULT_INPUTS: FinancialInputs = {
  clientsPerYear: 16,
  auditPrice: 1000,
  salesConversionRate: 0.6,
  averageBuildPrice: 3500,
  monthlyRetainer: 200,
  retainerConversionRate: 0.6,
  monthlyChurn: 0.03,
  customerAcquisitionCost: 400,
  deliveryHoursPerClient: 40,
  auditHours: 6,
  salesHoursPerClient: 6,
  supportHoursPerClientMonthly: 2,
  founderDeliveryShare: 1,
  contractorHourlyRate: 45,
  founderHourlyOpportunityCost: 60,
  softwareCostsMonthly: 150,
  aiApiCostPerClientMonthly: 15,
  hostingCostPerClientMonthly: 10,
  initialInvestment: 2000,
};

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));
const round2 = (n: number) => Math.round(n * 100) / 100;

export function validateInputs(i: FinancialInputs): string[] {
  const errors: string[] = [];
  for (const [k, v] of Object.entries(i)) {
    if (typeof v !== "number" || !Number.isFinite(v)) errors.push(`${k} must be a number`);
    else if (v < 0) errors.push(`${k} cannot be negative`);
  }
  for (const k of ["salesConversionRate", "retainerConversionRate", "monthlyChurn", "founderDeliveryShare"] as const) {
    if (i[k] > 1) errors.push(`${k} must be between 0 and 1`);
  }
  if (i.salesConversionRate === 0 && i.clientsPerYear > 0) errors.push("salesConversionRate must be above 0 to win clients");
  return errors;
}

export function runFinancialModel(raw: FinancialInputs, horizon = HORIZON_MONTHS): FinancialResults {
  const i: FinancialInputs = {
    ...raw,
    salesConversionRate: clamp01(raw.salesConversionRate),
    retainerConversionRate: clamp01(raw.retainerConversionRate),
    monthlyChurn: clamp01(raw.monthlyChurn),
    founderDeliveryShare: clamp01(raw.founderDeliveryShare),
  };
  const warnings: string[] = [];
  const newPerMonth = i.clientsPerYear / 12;
  const auditsPerMonth = i.salesConversionRate > 0 ? newPerMonth / i.salesConversionRate : 0;
  const contractorShare = 1 - i.founderDeliveryShare;

  const months: MonthResult[] = [];
  let retained = 0;
  let cumulative = -i.initialInvestment;
  for (let m = 1; m <= horizon; m++) {
    const auditRevenue = auditsPerMonth * i.auditPrice;
    const buildRevenue = newPerMonth * i.averageBuildPrice;
    const recurringRevenue = retained * i.monthlyRetainer;
    const revenue = auditRevenue + buildRevenue + recurringRevenue;

    const deliveryHours = newPerMonth * i.deliveryHoursPerClient + auditsPerMonth * i.auditHours;
    const supportHours = retained * i.supportHoursPerClientMonthly;
    const contractorCost = (deliveryHours + supportHours) * contractorShare * i.contractorHourlyRate;
    const aiCost = (retained + newPerMonth) * i.aiApiCostPerClientMonthly;
    const hostingCost = retained * i.hostingCostPerClientMonthly;
    const directCosts = contractorCost + aiCost + hostingCost;
    const grossProfit = revenue - directCosts;

    const operatingCosts = i.softwareCostsMonthly + newPerMonth * i.customerAcquisitionCost;
    const operatingProfit = grossProfit - operatingCosts;
    cumulative += operatingProfit;

    const founderHours =
      (deliveryHours + supportHours) * i.founderDeliveryShare + newPerMonth * i.salesHoursPerClient;

    months.push({
      month: m,
      newClients: newPerMonth,
      audits: auditsPerMonth,
      retainedClients: retained,
      auditRevenue,
      buildRevenue,
      recurringRevenue,
      revenue,
      directCosts,
      grossProfit,
      operatingCosts,
      operatingProfit,
      founderHours,
      cumulativeCash: cumulative,
    });
    // Retainers start the month after the build completes.
    retained = retained * (1 - i.monthlyChurn) + newPerMonth * i.retainerConversionRate;
  }

  const y1 = months.slice(0, 12);
  const sum = (f: (r: MonthResult) => number) => y1.reduce((s, r) => s + f(r), 0);
  const revenue = sum((r) => r.revenue);
  const grossProfit = sum((r) => r.grossProfit);
  const operatingProfit = sum((r) => r.operatingProfit);
  const founderHours = sum((r) => r.founderHours);
  // MRR at the end of month 12 = clients retained going into month 13.
  const yearEndRetainedClients = months[12]?.retainedClients ?? retained;
  const yearEndMrr = yearEndRetainedClients * i.monthlyRetainer;

  // Unit economics per won build client.
  const auditsPerClient = i.salesConversionRate > 0 ? 1 / i.salesConversionRate : 0;
  const buildDirect =
    (i.deliveryHoursPerClient + auditsPerClient * i.auditHours) * contractorShare * i.contractorHourlyRate +
    i.aiApiCostPerClientMonthly;
  const buildGrossProfit = i.averageBuildPrice + auditsPerClient * i.auditPrice - buildDirect;
  const retainerMonthlyGross =
    i.monthlyRetainer -
    i.supportHoursPerClientMonthly * contractorShare * i.contractorHourlyRate -
    i.aiApiCostPerClientMonthly -
    i.hostingCostPerClientMonthly;
  const lifetimeMonths =
    i.retainerConversionRate === 0 ? null : i.monthlyChurn > 0 ? Math.min(MAX_LIFETIME_MONTHS, 1 / i.monthlyChurn) : MAX_LIFETIME_MONTHS;
  if (i.monthlyChurn === 0 && i.retainerConversionRate > 0) {
    warnings.push(`Zero churn assumed; retainer lifetime capped at ${MAX_LIFETIME_MONTHS} months.`);
  }
  if (retainerMonthlyGross < 0) warnings.push("Retainer is loss-making after support, AI and hosting costs.");
  const ltv = buildGrossProfit + i.retainerConversionRate * retainerMonthlyGross * (lifetimeMonths ?? 0);
  const ltvToCac = i.customerAcquisitionCost > 0 ? ltv / i.customerAcquisitionCost : null;
  const contributionPerClient = ltv - i.customerAcquisitionCost;
  let cacPaybackMonths: number | null = null;
  if (buildGrossProfit >= i.customerAcquisitionCost) cacPaybackMonths = 0;
  else if (retainerMonthlyGross * i.retainerConversionRate > 0) {
    cacPaybackMonths = (i.customerAcquisitionCost - buildGrossProfit) / (retainerMonthlyGross * i.retainerConversionRate);
  }

  const breakEvenIdx = months.findIndex((r) => r.cumulativeCash >= 0);
  const breakEvenMonth = breakEvenIdx === -1 ? null : months[breakEvenIdx].month;
  if (breakEvenMonth === null) warnings.push(`Initial investment is not recovered within ${horizon} months.`);

  // Clients/year needed to cover fixed annual overheads + initial investment in year 1,
  // using first-year contribution per client (build + in-year retainer gross).
  const avgRetainedMonthsInYear1 = (11 / 2) * i.retainerConversionRate; // won evenly; ~5.5 retainer months on average (ignoring churn)
  const firstYearContribution = buildGrossProfit + avgRetainedMonthsInYear1 * retainerMonthlyGross - i.customerAcquisitionCost;
  const fixedAnnual = i.softwareCostsMonthly * 12 + i.initialInvestment;
  const breakEvenClientsPerYear = firstYearContribution > 0 ? Math.ceil(fixedAnnual / firstYearContribution) : null;
  if (firstYearContribution <= 0) warnings.push("Each client loses money in year one; no break-even client count exists.");

  const economicProfit = operatingProfit - founderHours * i.founderHourlyOpportunityCost;

  return {
    months,
    year1: {
      revenue: round2(revenue),
      monthlyRevenueAverage: round2(revenue / 12),
      auditRevenue: round2(sum((r) => r.auditRevenue)),
      buildRevenue: round2(sum((r) => r.buildRevenue)),
      collectedRecurringRevenue: round2(sum((r) => r.recurringRevenue)),
      grossProfit: round2(grossProfit),
      grossMarginPct: revenue > 0 ? round2((grossProfit / revenue) * 100) : null,
      operatingProfit: round2(operatingProfit),
      operatingMarginPct: revenue > 0 ? round2((operatingProfit / revenue) * 100) : null,
      founderHours: round2(founderHours),
      profitPerFounderHour: founderHours > 0 ? round2(operatingProfit / founderHours) : null,
      economicProfit: round2(economicProfit),
      acquisitionSpend: round2(i.clientsPerYear * i.customerAcquisitionCost),
      yearEndMrr: round2(yearEndMrr),
      yearEndArr: round2(yearEndMrr * 12),
      yearEndRetainedClients: round2(yearEndRetainedClients),
    },
    unitEconomics: {
      customerAcquisitionCost: i.customerAcquisitionCost,
      customerLifetimeValue: round2(ltv),
      ltvToCac: ltvToCac === null ? null : round2(ltvToCac),
      expectedRetainerLifetimeMonths: lifetimeMonths === null ? null : round2(lifetimeMonths),
      contributionPerClient: round2(contributionPerClient),
      cacPaybackMonths: cacPaybackMonths === null ? null : round2(cacPaybackMonths),
    },
    breakEvenMonth,
    paybackPeriodMonths: i.initialInvestment > 0 ? breakEvenMonth : 0,
    breakEvenClientsPerYear,
    warnings,
  };
}

export type ScenarioKind = "conservative" | "expected" | "optimistic";

/** Scenario adjustments applied to the expected inputs. Transparent and editable in code review. */
export const SCENARIO_ADJUSTMENTS: Record<ScenarioKind, Partial<Record<keyof FinancialInputs, number>>> = {
  conservative: {
    clientsPerYear: 0.6,
    salesConversionRate: 0.8,
    retainerConversionRate: 0.75,
    monthlyChurn: 1.5,
    deliveryHoursPerClient: 1.25,
    customerAcquisitionCost: 1.3,
  },
  expected: {},
  optimistic: {
    clientsPerYear: 1.3,
    salesConversionRate: 1.1,
    retainerConversionRate: 1.15,
    monthlyChurn: 0.7,
    deliveryHoursPerClient: 0.85,
    customerAcquisitionCost: 0.85,
  },
};

export function applyScenario(inputs: FinancialInputs, kind: ScenarioKind): FinancialInputs {
  const adj = SCENARIO_ADJUSTMENTS[kind];
  const out = { ...inputs };
  for (const [k, factor] of Object.entries(adj) as [keyof FinancialInputs, number][]) {
    out[k] = inputs[k] * factor;
  }
  out.salesConversionRate = clamp01(out.salesConversionRate);
  out.retainerConversionRate = clamp01(out.retainerConversionRate);
  out.monthlyChurn = clamp01(out.monthlyChurn);
  return out;
}

export function runScenarios(inputs: FinancialInputs): Record<ScenarioKind, FinancialResults> {
  return {
    conservative: runFinancialModel(applyScenario(inputs, "conservative")),
    expected: runFinancialModel(inputs),
    optimistic: runFinancialModel(applyScenario(inputs, "optimistic")),
  };
}

export interface CommercialModel {
  label: string;
  averageBuildPrice: number;
  monthlyRetainer: number;
  clientsPerYear: number;
  auditPrice: number;
}

/** Brief §2 — configurable hypotheses, not validated facts. */
export const FIRSTLIGHT_CURRENT_MODEL: CommercialModel = {
  label: "Current FirstLight model",
  averageBuildPrice: 3500,
  monthlyRetainer: 200,
  clientsPerYear: 16,
  auditPrice: 1000,
};

export const FIRSTLIGHT_TARGET_MODEL: CommercialModel = {
  label: "Target productised model",
  averageBuildPrice: 6500,
  monthlyRetainer: 650,
  clientsPerYear: 16,
  auditPrice: 1000,
};

export function compareModels(base: FinancialInputs, current: CommercialModel, target: CommercialModel) {
  const make = (m: CommercialModel): FinancialInputs => ({
    ...base,
    averageBuildPrice: m.averageBuildPrice,
    monthlyRetainer: m.monthlyRetainer,
    clientsPerYear: m.clientsPerYear,
    auditPrice: m.auditPrice,
  });
  const currentResult = runFinancialModel(make(current));
  const targetResult = runFinancialModel(make(target));
  return {
    current: { model: current, result: currentResult },
    target: { model: target, result: targetResult },
    delta: {
      revenue: round2(targetResult.year1.revenue - currentResult.year1.revenue),
      operatingProfit: round2(targetResult.year1.operatingProfit - currentResult.year1.operatingProfit),
      yearEndArr: round2(targetResult.year1.yearEndArr - currentResult.year1.yearEndArr),
      profitPerFounderHour:
        currentResult.year1.profitPerFounderHour !== null && targetResult.year1.profitPerFounderHour !== null
          ? round2(targetResult.year1.profitPerFounderHour - currentResult.year1.profitPerFounderHour)
          : null,
    },
  };
}
