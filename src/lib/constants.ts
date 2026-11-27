/** Brief §8 starting industries — suggestions only; the platform is not restricted to these. */
export const INITIAL_INDUSTRIES = [
  "Accountancy",
  "Financial services",
  "Wealth management",
  "Manufacturing",
  "Engineering",
  "Commercial cleaning",
  "Facilities management",
  "Construction",
  "Specialist trade contractors",
  "Waste management",
  "Logistics",
  "Private healthcare",
  "Dental practices",
  "Elderly care",
  "Recruitment",
  "Property management",
  "Insurance",
  "Legal services",
];

export const UK_REGIONS = [
  "United Kingdom",
  "England",
  "Scotland",
  "Wales",
  "Northern Ireland",
  "North West England",
  "North East England",
  "Yorkshire and the Humber",
  "East Midlands",
  "West Midlands",
  "East of England",
  "London",
  "South East England",
  "South West England",
];

export const COMPANY_SIZES = ["Micro (1–9)", "Small (10–49)", "Medium (50–249)", "Large (250+)", "5–30 employees", "Any"];
export const TURNOVER_BANDS = ["Under £1m", "£1m–£5m", "£5m–£25m", "£25m–£100m", "Over £100m", "Any"];

export const DEMAND_DRIVERS = [
  "increasing_demand", "regulatory_change", "labour_shortage", "demographic_shift", "technological_disruption",
  "rising_costs", "poor_supplier_satisfaction", "underserved_geography", "unfashionable_industry",
  "recurring_requirement", "procurement_activity", "process_inefficiency", "other",
] as const;
