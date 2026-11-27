/**
 * Product Studio calculations (brief §14).
 * All outputs are estimates derived from the blueprint's stated inputs.
 */

export interface BlueprintComponent {
  name: string;
  /** standard = reusable across customers; custom = built per customer. */
  kind: "standard" | "custom";
  /** Hours to deploy/configure this component for one customer. */
  hours: number;
  notes?: string;
}

export interface BlueprintEconomicsInput {
  components: BlueprintComponent[];
  buildPrice: number;
  monthlyRetainer: number;
  operatingCostMonthly: number;
  supportHoursMonthly: number;
  /** % of delivery hours performed by the founder (0–100). */
  founderSharePct: number;
  contractorRate: number;
  /** One-off cost to build the reusable product. */
  developmentCost: number;
  founderWeeklyCapacityHours: number;
}

export interface BlueprintEconomics {
  totalHours: number;
  standardHours: number;
  customHours: number;
  /** % of delivery hours that are reusable/standard. */
  reusablePctByHours: number | null;
  /** % of components that are standard. */
  reusablePctByCount: number | null;
  estimatedDeliveryWeeks: number | null;
  founderBuildHours: number;
  buildDeliveryCost: number;
  buildGrossProfit: number;
  buildGrossMarginPct: number | null;
  retainerMonthlyCost: number;
  retainerMonthlyGrossProfit: number;
  retainerGrossMarginPct: number | null;
  firstYearRevenuePerCustomer: number;
  firstYearGrossProfitPerCustomer: number;
  firstYearFounderHoursPerCustomer: number;
  contributionPerFounderHour: number | null;
  breakEvenCustomers: number | null;
  annualRecurringRevenuePerCustomer: number;
  warnings: string[];
}

const r2 = (n: number) => Math.round(n * 100) / 100;

export function blueprintEconomics(i: BlueprintEconomicsInput): BlueprintEconomics {
  const warnings: string[] = [];
  const valid = i.components.filter((c) => Number.isFinite(c.hours) && c.hours >= 0);
  const totalHours = valid.reduce((s, c) => s + c.hours, 0);
  const standardHours = valid.filter((c) => c.kind === "standard").reduce((s, c) => s + c.hours, 0);
  const customHours = totalHours - standardHours;
  const founderShare = Math.min(100, Math.max(0, i.founderSharePct)) / 100;

  const founderBuildHours = totalHours * founderShare;
  const buildDeliveryCost = totalHours * (1 - founderShare) * i.contractorRate + i.operatingCostMonthly;
  const buildGrossProfit = i.buildPrice - buildDeliveryCost;

  const retainerMonthlyCost =
    i.operatingCostMonthly + i.supportHoursMonthly * (1 - founderShare) * i.contractorRate;
  const retainerMonthlyGrossProfit = i.monthlyRetainer - retainerMonthlyCost;

  // First year: build in month 1, retainer for the remaining 11 months.
  const firstYearRevenuePerCustomer = i.buildPrice + i.monthlyRetainer * 11;
  const firstYearGrossProfitPerCustomer = buildGrossProfit + retainerMonthlyGrossProfit * 11;
  const firstYearFounderHoursPerCustomer = founderBuildHours + i.supportHoursMonthly * founderShare * 11;

  const contributionPerFounderHour =
    firstYearFounderHoursPerCustomer > 0 ? firstYearGrossProfitPerCustomer / firstYearFounderHoursPerCustomer : null;

  let breakEvenCustomers: number | null = null;
  if (i.developmentCost <= 0) breakEvenCustomers = 0;
  else if (firstYearGrossProfitPerCustomer > 0) breakEvenCustomers = Math.ceil(i.developmentCost / firstYearGrossProfitPerCustomer);
  else warnings.push("Each customer is loss-making in year one, so the development cost is never recovered.");

  if (totalHours === 0) warnings.push("No component hours entered; delivery time and margins are not meaningful.");
  if (i.monthlyRetainer > 0 && retainerMonthlyGrossProfit < 0) warnings.push("Retainer does not cover its own running and support costs.");
  if (totalHours > 0 && standardHours / totalHours < 0.5) warnings.push("Less than half of delivery effort is reusable — this is closer to bespoke consultancy than a product.");

  return {
    totalHours: r2(totalHours),
    standardHours: r2(standardHours),
    customHours: r2(customHours),
    reusablePctByHours: totalHours > 0 ? r2((standardHours / totalHours) * 100) : null,
    reusablePctByCount: valid.length > 0 ? r2((valid.filter((c) => c.kind === "standard").length / valid.length) * 100) : null,
    estimatedDeliveryWeeks:
      i.founderWeeklyCapacityHours > 0 && totalHours > 0
        ? r2(Math.max(founderBuildHours / i.founderWeeklyCapacityHours, totalHours / (i.founderWeeklyCapacityHours * 2)))
        : null,
    founderBuildHours: r2(founderBuildHours),
    buildDeliveryCost: r2(buildDeliveryCost),
    buildGrossProfit: r2(buildGrossProfit),
    buildGrossMarginPct: i.buildPrice > 0 ? r2((buildGrossProfit / i.buildPrice) * 100) : null,
    retainerMonthlyCost: r2(retainerMonthlyCost),
    retainerMonthlyGrossProfit: r2(retainerMonthlyGrossProfit),
    retainerGrossMarginPct: i.monthlyRetainer > 0 ? r2((retainerMonthlyGrossProfit / i.monthlyRetainer) * 100) : null,
    firstYearRevenuePerCustomer: r2(firstYearRevenuePerCustomer),
    firstYearGrossProfitPerCustomer: r2(firstYearGrossProfitPerCustomer),
    firstYearFounderHoursPerCustomer: r2(firstYearFounderHoursPerCustomer),
    contributionPerFounderHour: contributionPerFounderHour === null ? null : r2(contributionPerFounderHour),
    breakEvenCustomers,
    annualRecurringRevenuePerCustomer: r2(i.monthlyRetainer * 12),
    warnings,
  };
}
