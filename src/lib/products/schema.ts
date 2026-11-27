import { z } from "zod";

const list = z.array(z.string().trim().min(1).max(300)).max(40);
export const BlueprintInput = z.object({
  name: z.string().trim().min(3).max(200),
  target_customer: z.string().max(1000),
  problem: z.string().max(3000),
  value_proposition: z.string().max(3000),
  standard_scope: z.string().max(5000),
  deliverables: list,
  technology: list,
  integrations: list,
  deployment_process: z.string().max(5000),
  components: z.array(z.object({ name: z.string().trim().min(1).max(200), kind: z.enum(["standard", "custom"]), hours: z.number().min(0).max(2000), notes: z.string().max(500).optional() })).max(60),
  operating_cost_monthly_gbp: z.number().min(0).max(1e6),
  development_cost_gbp: z.number().min(0).max(1e7),
  build_price_gbp: z.number().min(0).max(1e7),
  monthly_retainer_gbp: z.number().min(0).max(1e6),
  support_hours_monthly: z.number().min(0).max(1000),
  founder_share_pct: z.number().min(0).max(100),
  contractor_rate_gbp: z.number().min(0).max(5000),
  founder_weekly_capacity_hours: z.number().min(1).max(100),
  expected_customer_roi: z.string().max(3000),
  support_requirements: z.string().max(3000),
  data_protection: z.string().max(5000),
  limitations: list,
  is_template: z.boolean(),
  status: z.enum(["draft", "active", "archived"]),
});
export type BlueprintInputT = z.infer<typeof BlueprintInput>;
