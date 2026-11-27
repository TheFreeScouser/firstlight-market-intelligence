/**
 * Organisation settings: typed, validated JSON sections stored in mi_settings.
 * All commercial values are hypotheses until validated (brief §2).
 */
import { z } from "zod";
import { DEFAULT_BUDGETS } from "@/lib/domain/cost";
import { DEFAULT_THRESHOLDS } from "@/lib/domain/scoring";
import { DEFAULT_GATES } from "@/lib/domain/validation";
import type { AiProviderId } from "@/lib/ai/types";

export const MODEL_DEFAULTS: Record<AiProviderId, { extraction: string; synthesis: string }> = {
  anthropic: { extraction: "claude-haiku-5-5", synthesis: "claude-opus-5-5" },
  openai: { extraction: "gpt-5-mini", synthesis: "gpt-5" },
  gemini: { extraction: "gemini-2.5-flash", synthesis: "gemini-2.5-flash" },
  test: { extraction: "test-extraction", synthesis: "test-synthesis" },
};

const modelName = z.string().regex(/^[A-Za-z0-9._:/-]{2,80}$/);

export const AiSettingsSchema = z.object({
  provider: z.enum(["anthropic", "openai", "gemini", "test"]).default("anthropic"),
  extractionModel: modelName.optional(),
  synthesisModel: modelName.optional(),
  /** USD per million tokens; overrides built-in price list. */
  priceOverrides: z.record(z.string(), z.object({ input: z.number().min(0), output: z.number().min(0) })).default({}),
  synthesisEffort: z.enum(["low", "medium", "high"]).default("medium"),
});

export const SearchSettingsSchema = z.object({
  provider: z.enum(["auto", "tavily", "brave", "serper", "none", "test"]).default("auto"),
  useGovUk: z.boolean().default(true),
  useContractsFinder: z.boolean().default(true),
  useFindATender: z.boolean().default(true),
  useCompaniesHouse: z.boolean().default(true),
  cacheHours: z.number().min(0).max(24 * 30).default(72),
  respectRobotsTxt: z.literal(true).default(true),
});

export const BudgetSettingsSchema = z.object({
  dailyLimitGbp: z.number().min(0).max(10_000).default(DEFAULT_BUDGETS.dailyLimitGbp),
  monthlyLimitGbp: z.number().min(0).max(100_000).default(DEFAULT_BUDGETS.monthlyLimitGbp),
  perJobDefaultGbp: z.number().min(0).max(1_000).default(DEFAULT_BUDGETS.perJobDefaultGbp),
  approvalThresholdGbp: z.number().min(0).max(1_000).default(DEFAULT_BUDGETS.approvalThresholdGbp),
});

export const ScoringSettingsSchema = z.object({
  high: z.number().min(0).max(100).default(DEFAULT_THRESHOLDS.high),
  investigate: z.number().min(0).max(100).default(DEFAULT_THRESHOLDS.investigate),
  weak: z.number().min(0).max(100).default(DEFAULT_THRESHOLDS.weak),
  minCoverage: z.number().min(0).max(100).default(DEFAULT_THRESHOLDS.minCoverage),
  scoreChangeAlertThreshold: z.number().min(0).max(100).default(5),
});

export const GateSettingsSchema = z.object({
  minDiscoveryConversations: z.number().int().min(0).max(1000).default(DEFAULT_GATES.minDiscoveryConversations),
  minProblemConfirmations: z.number().int().min(0).max(1000).default(DEFAULT_GATES.minProblemConfirmations),
  minWillingToPay: z.number().int().min(0).max(1000).default(DEFAULT_GATES.minWillingToPay),
  minPaidPilots: z.number().int().min(0).max(1000).default(DEFAULT_GATES.minPaidPilots),
  minDeliveryMarginPct: z.number().min(0).max(100).default(DEFAULT_GATES.minDeliveryMarginPct),
});

export const CommercialSettingsSchema = z.object({
  auditPrice: z.number().min(0).default(1000),
  currentBuildPrice: z.number().min(0).default(3500),
  currentRetainer: z.number().min(0).default(200),
  currentClientsPerYear: z.number().min(0).default(16),
  targetBuildPrice: z.number().min(0).default(6500),
  targetRetainer: z.number().min(0).default(650),
  targetClientsPerYear: z.number().min(0).default(16),
  standardisationTargetPct: z.number().min(0).max(100).default(80),
  founderWeeklyHours: z.number().min(0).max(100).default(30),
  businessContext: z
    .string()
    .max(4000)
    .default(
      "FirstLight AI is a UK AI automation consultancy that reduces manual administration and automates repetitive processes for businesses. It is moving from bespoke consultancy towards productised offers (≈80% standard, 20% custom), maximising profit per founder hour and recurring revenue.",
    ),
});

export const EmailSettingsSchema = z.object({
  enabled: z.boolean().default(false),
  recipients: z.array(z.email()).max(10).default([]),
  minSeverity: z.enum(["info", "warning", "critical"]).default("warning"),
});

export const PrivacySettingsSchema = z.object({
  /** Brief §23: confidential customer information is not sent to AI providers by default. */
  sendCustomerDataToAi: z.boolean().default(false),
});

export const SettingsSchema = z.object({
  ai: AiSettingsSchema,
  search: SearchSettingsSchema,
  budgets: BudgetSettingsSchema,
  scoring: ScoringSettingsSchema,
  validation_gates: GateSettingsSchema,
  commercial: CommercialSettingsSchema,
  email: EmailSettingsSchema,
  privacy: PrivacySettingsSchema,
});
export type OrgSettings = z.infer<typeof SettingsSchema>;

export type SettingsRow = Partial<Record<keyof OrgSettings, unknown>>;

/** Parse a stored row, filling defaults and ignoring invalid sections (logged by caller). */
export function parseSettings(row: SettingsRow | null | undefined): OrgSettings {
  const section = <S extends z.ZodType>(schema: S, value: unknown): z.infer<S> => {
    const r = schema.safeParse(value ?? {});
    return r.success ? r.data : schema.parse({});
  };
  return {
    ai: section(AiSettingsSchema, row?.ai),
    search: section(SearchSettingsSchema, row?.search),
    budgets: section(BudgetSettingsSchema, row?.budgets),
    scoring: section(ScoringSettingsSchema, row?.scoring),
    validation_gates: section(GateSettingsSchema, row?.validation_gates),
    commercial: section(CommercialSettingsSchema, row?.commercial),
    email: section(EmailSettingsSchema, row?.email),
    privacy: section(PrivacySettingsSchema, row?.privacy),
  };
}

export function resolveModels(ai: OrgSettings["ai"]): { extraction: string; synthesis: string } {
  const d = MODEL_DEFAULTS[ai.provider];
  return { extraction: ai.extractionModel ?? d.extraction, synthesis: ai.synthesisModel ?? d.synthesis };
}
