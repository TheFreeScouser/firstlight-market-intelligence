/**
 * Report builders. Reports are compiled from stored research records so
 * every finding links back to evidence. The AI-written executive summary is
 * only used where the Executive Analyst produced one; otherwise summaries
 * are compiled deterministically from the data.
 */
import { toJson } from "@/lib/json";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";
import { CLASSIFICATION_LABELS, type ScoreClassification } from "@/lib/domain/scoring";
import { STAGE_LABELS, evaluateGates, type ValidationStage } from "@/lib/domain/validation";
import { blueprintEconomics, type BlueprintComponent } from "@/lib/domain/product";
import { parseSettings } from "@/lib/settings";
import type { ExecutiveOutput } from "@/lib/research/schemas";
import { CitationBook, REPORT_TYPES, renderMarkdown, type Basis, type ReportContent, type ReportType } from "./content";

type Client = SupabaseClient<Database>;

const today = () => new Date().toISOString().slice(0, 10);
const gbp = (n: number | null | undefined) => (n === null || n === undefined ? "Insufficient evidence" : `£${Math.round(Number(n)).toLocaleString("en-GB")}`);
const label = (c: string | null) => (c ? CLASSIFICATION_LABELS[c as ScoreClassification] ?? c : "Not scored");

async function evidenceCitations(client: Client, book: CitationBook, ids: string[]) {
  const unique = [...new Set(ids)].slice(0, 150);
  if (unique.length === 0) return;
  const { data } = await client
    .from("mi_evidence")
    .select("id, extract, evidence_type, published_at, retrieved_at, mi_research_sources(url, title, publisher, published_at, retrieved_at)")
    .in("id", unique);
  const order = new Map(unique.map((id, i) => [id, i]));
  for (const e of (data ?? []).sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0))) {
    const s = e.mi_research_sources as unknown as { url: string; title: string | null; publisher: string | null; published_at: string | null; retrieved_at: string | null } | null;
    book.add({
      evidenceId: e.id,
      title: s?.title ?? null,
      url: s?.url ?? null,
      publisher: s?.publisher ?? null,
      publishedAt: e.published_at ?? s?.published_at ?? null,
      retrievedAt: e.retrieved_at ?? s?.retrieved_at ?? null,
      evidenceType: e.evidence_type as Basis,
      extract: e.extract,
    });
  }
}

async function saveReport(
  client: Client,
  orgId: string,
  content: ReportContent,
  links: { marketId?: string | null; opportunityId?: string | null; blueprintId?: string | null; jobId?: string | null; userId?: string | null },
) {
  const { data, error } = await client
    .from("mi_research_reports")
    .insert({
      org_id: orgId,
      report_type: content.type,
      title: content.title,
      market_id: links.marketId ?? null,
      opportunity_id: links.opportunityId ?? null,
      blueprint_id: links.blueprintId ?? null,
      job_id: links.jobId ?? null,
      research_date: content.researchDate,
      content: toJson(content),
      content_md: renderMarkdown(content),
      created_by: links.userId ?? null,
    })
    .select("id")
    .single();
  if (error || !data) throw new Error(`Could not save report: ${error?.message ?? "unknown"}`);
  return data;
}

async function opportunityRows(client: Client, ids: string[]) {
  if (ids.length === 0) return [];
  const { data } = await client.from("mi_opportunities").select("*").in("id", ids);
  return (data ?? []).sort((a, b) => Number(b.user_score ?? b.ai_score ?? -1) - Number(a.user_score ?? a.ai_score ?? -1));
}

async function linkedEvidenceIds(client: Client, opportunityIds: string[]) {
  if (opportunityIds.length === 0) return [];
  const { data } = await client.from("mi_opportunity_evidence").select("evidence_id").in("opportunity_id", opportunityIds);
  return (data ?? []).map((d) => d.evidence_id);
}

function opportunityTable(opps: Awaited<ReturnType<typeof opportunityRows>>) {
  return {
    columns: ["Opportunity", "Score /100", "Coverage", "Evidence confidence", "Classification", "Red team", "Stage"],
    rows: opps.map((o) => [
      o.name,
      o.user_score ?? o.ai_score,
      o.score_coverage !== null ? `${o.score_coverage}%` : null,
      o.evidence_confidence,
      label(o.classification),
      o.red_team_verdict,
      STAGE_LABELS[o.validation_stage as ValidationStage],
    ]),
  };
}

// ---------------------------------------------------------------------------
// Pipeline report (Industry Analysis with Executive Analyst output)
// ---------------------------------------------------------------------------
export async function buildOpportunityReport(
  client: Client,
  orgId: string,
  input: {
    jobId: string;
    marketId: string | null;
    opportunityIds: string[];
    executive: Omit<ExecutiveOutput, "next_actions"> & { next_actions: (ExecutiveOutput["next_actions"][number] & { opportunity_id: string | null })[] };
    warnings: string[];
    stats: Record<string, number>;
    objective: string;
  },
) {
  const book = new CitationBook();
  const findingIds = input.executive.key_findings.flatMap((f) => f.evidence_ids);
  await evidenceCitations(client, book, findingIds);
  const opps = await opportunityRows(client, input.opportunityIds);
  await evidenceCitations(client, book, await linkedEvidenceIds(client, input.opportunityIds));

  const { data: market } = input.marketId ? await client.from("mi_markets").select("name").eq("id", input.marketId).single() : { data: null };
  const { data: signals } = await client.from("mi_demand_signals").select("title, demand_driver, confidence, event_date, basis, id").eq("job_id", input.jobId).limit(40);
  const { data: assessment } = input.marketId
    ? await client.from("mi_competitor_assessments").select("*").eq("job_id", input.jobId).maybeSingle()
    : { data: null };
  const { data: reviews } = await client.from("mi_critical_reviews").select("opportunity_id, verdict, summary").eq("job_id", input.jobId);

  const content: ReportContent = {
    type: "industry_analysis",
    title: `${REPORT_TYPES.industry_analysis}: ${market?.name ?? input.objective.slice(0, 80)}`,
    researchDate: today(),
    generatedAt: new Date().toISOString(),
    headline: input.executive.headline,
    executiveSummary: input.executive.executive_summary,
    keyFindings: input.executive.key_findings.map((f) => ({
      text: f.finding,
      basis: f.basis,
      citations: f.evidence_ids.map((id) => book.get(id)).filter((n): n is number => n !== undefined),
    })),
    sections: [
      { heading: "Research objective", body: input.objective },
      {
        heading: "Research coverage",
        bullets: [
          `${input.stats.sourcesDiscovered ?? 0} sources discovered; ${input.stats.sourcesFetched ?? 0} fetched and read.`,
          `${input.stats.evidenceAccepted ?? 0} verbatim-verified evidence items recorded; ${input.stats.evidenceRejected ?? 0} unverifiable extracts rejected; ${input.stats.evidenceReused ?? 0} reused from earlier research.`,
        ],
      },
      { heading: "Opportunities", table: opportunityTable(opps) },
      {
        heading: "Demand and regulatory signals",
        table: { columns: ["Signal", "Driver", "Basis", "Confidence", "Event date"], rows: (signals ?? []).map((s) => [s.title, s.demand_driver.replace(/_/g, " "), s.basis.replace(/_/g, " "), s.confidence, s.event_date]) },
      },
      {
        heading: "Supply-gap assessment",
        body: assessment
          ? `Classification: **${assessment.classification.replace(/_/g, " ")}** (${assessment.suppliers_identified} supplier(s) identified with evidence). ${assessment.rationale}`
          : "Insufficient evidence.",
        bullets: assessment?.caveats ?? [],
      },
      {
        heading: "Critical review (red team)",
        bullets: (reviews ?? []).map((r) => `${opps.find((o) => o.id === r.opportunity_id)?.name ?? "Opportunity"} — **${r.verdict}**: ${r.summary}`),
      },
      ...(input.executive.avoid.length ? [{ heading: "Directions to avoid", bullets: input.executive.avoid }] : []),
    ],
    commercialImplications: input.executive.commercial_implications,
    risks: input.executive.risks_and_uncertainties,
    nextActions: input.executive.next_actions.map((a) => ({ action: a.action, rationale: a.rationale, priority: a.priority })),
    citations: book.all(),
    caveats: [
      ...input.warnings,
      "Opportunity scores and matrix positions are AI estimates pending customer validation.",
    ],
  };
  return saveReport(client, orgId, content, { marketId: input.marketId, jobId: input.jobId });
}

// ---------------------------------------------------------------------------
// On-demand reports (deterministic compilation from stored records)
// ---------------------------------------------------------------------------
export interface BuildArgs {
  type: Exclude<ReportType, "industry_analysis"> | "industry_analysis";
  marketId?: string | null;
  opportunityId?: string | null;
  blueprintId?: string | null;
  userId?: string | null;
}

export async function buildReport(client: Client, orgId: string, args: BuildArgs) {
  switch (args.type) {
    case "opportunity_assessment":
      return buildOpportunityAssessment(client, orgId, args);
    case "competitor_landscape":
    case "demand_supply_gap":
    case "industry_analysis":
      return buildMarketReport(client, orgId, args);
    case "productisation_proposal":
      return buildProductisation(client, orgId, args);
    case "commercial_validation":
      return buildValidation(client, orgId, args);
    case "executive_briefing":
    case "weekly_briefing":
      return buildBriefing(client, orgId, args);
  }
}

async function buildOpportunityAssessment(client: Client, orgId: string, args: BuildArgs) {
  if (!args.opportunityId) throw new Error("Select an opportunity");
  const [o] = await opportunityRows(client, [args.opportunityId]);
  if (!o) throw new Error("Opportunity not found");
  const book = new CitationBook();
  const { data: links } = await client.from("mi_opportunity_evidence").select("evidence_id, role").eq("opportunity_id", o.id);
  await evidenceCitations(client, book, (links ?? []).map((l) => l.evidence_id));
  const { data: scores } = await client.from("mi_opportunity_scores").select("*").eq("opportunity_id", o.id);
  const { data: review } = await client.from("mi_critical_reviews").select("*").eq("opportunity_id", o.id).order("created_at", { ascending: false }).limit(1).maybeSingle();
  const explanations = (o.competing_explanations as { explanation: string; likelihood: string; how_to_test: string }[]) ?? [];
  const content: ReportContent = {
    type: "opportunity_assessment",
    title: `${REPORT_TYPES.opportunity_assessment}: ${o.name}`,
    researchDate: (o.updated_at ?? o.created_at).slice(0, 10),
    generatedAt: new Date().toISOString(),
    executiveSummary: `${o.name}. Target customer: ${o.target_customer}. Problem: ${o.customer_problem} Current score ${o.user_score ?? o.ai_score ?? "n/a"}/100 (${o.score_coverage ?? 0}% of criteria evidenced, classification: ${label(o.classification)}), evidence confidence ${o.evidence_confidence ?? 0}/100, validation stage: ${STAGE_LABELS[o.validation_stage as ValidationStage]}.${o.red_team_verdict ? ` Red-team verdict: ${o.red_team_verdict}.` : ""}`,
    keyFindings: (scores ?? [])
      .filter((s) => (s.evidence_ids ?? []).length > 0)
      .map((s) => ({
        text: `${s.criterion_key.replace(/_/g, " ")}: ${s.user_score ?? s.ai_score ?? "unknown"}/10 — ${s.rationale ?? ""}`,
        basis: "ai_inference" as Basis,
        citations: (s.evidence_ids ?? []).map((id) => book.get(id)).filter((n): n is number => n !== undefined),
      })),
    sections: [
      {
        heading: "Opportunity profile",
        table: {
          columns: ["Field", "Value"],
          rows: [
            ["Industry", o.industry],
            ["Target customer", o.target_customer],
            ["Customer problem", o.customer_problem],
            ["Current workaround", o.current_workaround ?? "Insufficient evidence"],
            ["Estimated cost of problem", o.problem_cost_estimate ?? "Insufficient evidence"],
            ["Proposed solution", o.proposed_solution],
            ["Regulatory considerations", o.regulatory_considerations],
            ["Suggested build price", gbp(o.suggested_build_price_gbp)],
            ["Suggested retainer", o.suggested_retainer_gbp !== null ? `${gbp(o.suggested_retainer_gbp)}/month` : "Insufficient evidence"],
            ["Delivery effort", o.delivery_effort],
            ["Recurring revenue potential", o.recurring_revenue_potential],
            ["Market size estimate", o.market_size_estimate ? `${o.market_size_estimate} (basis: ${o.market_size_basis})` : "Insufficient evidence"],
          ],
        },
      },
      { heading: "Demand evidence", body: o.demand_summary ?? "Insufficient evidence." },
      { heading: "Supply-gap evidence", body: o.supply_gap_summary ?? "Insufficient evidence." },
      {
        heading: "Score breakdown",
        table: {
          columns: ["Criterion", "AI score", "User score", "Rationale"],
          rows: (scores ?? []).map((s) => [s.criterion_key.replace(/_/g, " "), s.ai_score ?? "Unknown", s.user_score, s.rationale]),
        },
      },
      { heading: "Key assumptions", bullets: o.key_assumptions },
      { heading: "Competing explanations for the apparent gap", bullets: explanations.map((e) => `${e.explanation} (likelihood: ${e.likelihood}; test: ${e.how_to_test})`) },
      ...(review ? [{ heading: `Red-team review: ${review.verdict}`, body: review.summary, bullets: review.disconfirming_tests.map((t) => `Disconfirming test: ${t}`) }] : []),
    ],
    commercialImplications: [o.pricing_rationale, o.money_rationale, o.ease_rationale].filter((x): x is string => Boolean(x)),
    risks: o.risks,
    nextActions: o.recommended_validation.map((a) => ({ action: a })),
    citations: book.all(),
    caveats: ["Scores, pricing and profit estimates are not validated market facts."],
  };
  return saveReport(client, orgId, content, { opportunityId: o.id, marketId: o.market_id, userId: args.userId });
}

async function buildMarketReport(client: Client, orgId: string, args: BuildArgs) {
  if (!args.marketId) throw new Error("Select a market");
  const { data: market } = await client.from("mi_markets").select("*").eq("id", args.marketId).single();
  if (!market) throw new Error("Market not found");
  const book = new CitationBook();
  const { data: assessments } = await client.from("mi_competitor_assessments").select("*").eq("market_id", market.id).order("created_at", { ascending: false }).limit(1);
  const a = assessments?.[0];
  const { data: mc } = await client.from("mi_market_competitors").select("relevance, evidence_ids, mi_competitors(*)").eq("market_id", market.id);
  const { data: signals } = await client.from("mi_demand_signals").select("*").eq("market_id", market.id).order("research_timestamp", { ascending: false }).limit(50);
  const { data: pestle } = await client.from("mi_pestle_assessments").select("*").eq("market_id", market.id).order("created_at", { ascending: false }).limit(18);
  const { data: forces } = await client.from("mi_five_forces_assessments").select("*").eq("market_id", market.id).order("created_at", { ascending: false }).limit(5);
  const { data: opps } = await client.from("mi_opportunities").select("id").eq("market_id", market.id).eq("archived", false);
  const sigEvidence = signals?.length
    ? (await client.from("mi_demand_signal_evidence").select("signal_id, evidence_id").in("signal_id", signals.map((s) => s.id))).data ?? []
    : [];
  await evidenceCitations(client, book, [...(a?.evidence_ids ?? []), ...sigEvidence.map((s) => s.evidence_id), ...(mc ?? []).flatMap((m) => m.evidence_ids)]);
  const competitors = (mc ?? []).map((m) => ({ ...(m.mi_competitors as unknown as Database["public"]["Tables"]["mi_competitors"]["Row"]), relevance: m.relevance, evidence_ids: m.evidence_ids }));
  const cite = (ids: string[]) => ids.map((id) => book.get(id)).filter((n): n is number => n !== undefined);
  const type = args.type as ReportType;
  const sections: ReportContent["sections"] = [];
  if (type !== "competitor_landscape") {
    sections.push({
      heading: "Demand signals",
      table: { columns: ["Signal", "Driver", "Basis", "Confidence", "Published", "Refs"], rows: (signals ?? []).map((s) => [s.title, s.demand_driver.replace(/_/g, " "), s.basis.replace(/_/g, " "), s.confidence, s.publication_date, cite(sigEvidence.filter((e) => e.signal_id === s.id).map((e) => e.evidence_id)).map((n) => `[${n}]`).join("")]) },
    });
  }
  sections.push({
    heading: "Supplier landscape",
    table: {
      columns: ["Supplier", "Type", "Offering", "Pricing", "Relevance", "Last verified", "Refs"],
      rows: competitors.map((c) => [c.name, c.competitor_type, c.offering, c.pricing ?? "Not public", c.relevance, c.last_verified_at?.slice(0, 10) ?? null, cite(c.evidence_ids).map((n) => `[${n}]`).join("")]),
    },
  });
  sections.push({
    heading: "Supply-gap assessment",
    body: a ? `**${a.classification.replace(/_/g, " ")}** — ${a.rationale}` : "Insufficiently researched.",
    bullets: a ? [...a.unmet_requirements.map((u) => `Unmet requirement: ${u}`), ...a.caveats] : [],
  });
  if (type === "industry_analysis" || type === "demand_supply_gap") {
    sections.push({ heading: "PESTLE", table: { columns: ["Factor", "Title", "Impact", "Magnitude", "Basis"], rows: (pestle ?? []).map((p) => [p.factor, p.title, p.impact, p.magnitude, p.basis.replace(/_/g, " ")]) } });
    sections.push({ heading: "Porter's Five Forces", table: { columns: ["Force", "Intensity (0 weak – 10 strong)", "Rationale", "Basis"], rows: (forces ?? []).map((f) => [f.force.replace(/_/g, " "), f.intensity ?? "Unknown", f.rationale, f.basis.replace(/_/g, " ")]) } });
  }
  const oppRows = await opportunityRows(client, (opps ?? []).map((o) => o.id));
  if (oppRows.length) sections.push({ heading: "Opportunities in this market", table: opportunityTable(oppRows) });
  const content: ReportContent = {
    type,
    title: `${REPORT_TYPES[type]}: ${market.name}`,
    researchDate: market.last_researched_at?.slice(0, 10) ?? today(),
    generatedAt: new Date().toISOString(),
    executiveSummary: `${market.name} (${market.geography}). ${signals?.length ?? 0} demand/regulatory signal(s), ${competitors.length} evidenced supplier(s) and ${oppRows.length} opportunit${oppRows.length === 1 ? "y" : "ies"} recorded. Supply classification: ${a ? a.classification.replace(/_/g, " ") : "insufficiently researched"}.`,
    keyFindings: (signals ?? []).slice(0, 6).map((s) => ({ text: s.title, basis: s.basis as Basis, citations: cite(sigEvidence.filter((e) => e.signal_id === s.id).map((e) => e.evidence_id)) })),
    sections,
    commercialImplications: oppRows.slice(0, 5).map((o) => `${o.name}: ${label(o.classification)}${o.suggested_build_price_gbp ? `, suggested build ${gbp(o.suggested_build_price_gbp)}` : ""}.`),
    risks: a?.caveats ?? ["Supply has not been assessed."],
    nextActions: oppRows.slice(0, 3).flatMap((o) => o.recommended_validation.slice(0, 2).map((v) => ({ action: v, rationale: o.name }))),
    citations: book.all(),
    caveats: ["Compiled from stored research records. Absence of a supplier in this report does not mean none exist."],
  };
  return saveReport(client, orgId, content, { marketId: market.id, userId: args.userId });
}

async function buildProductisation(client: Client, orgId: string, args: BuildArgs) {
  if (!args.blueprintId) throw new Error("Select a product blueprint");
  const { data: b } = await client.from("mi_product_blueprints").select("*").eq("id", args.blueprintId).single();
  if (!b) throw new Error("Blueprint not found");
  const e = blueprintEconomics({
    components: (b.components as unknown as BlueprintComponent[]) ?? [],
    buildPrice: Number(b.build_price_gbp),
    monthlyRetainer: Number(b.monthly_retainer_gbp),
    operatingCostMonthly: Number(b.operating_cost_monthly_gbp),
    supportHoursMonthly: Number(b.support_hours_monthly),
    founderSharePct: Number(b.founder_share_pct),
    contractorRate: Number(b.contractor_rate_gbp),
    developmentCost: Number(b.development_cost_gbp),
    founderWeeklyCapacityHours: Number(b.founder_weekly_capacity_hours),
  });
  const review = b.productisation_review as { summary?: string; standardise?: string[]; automate?: string[]; delegate?: string[]; keep_custom?: string[] } | null;
  const content: ReportContent = {
    type: "productisation_proposal",
    title: `${REPORT_TYPES.productisation_proposal}: ${b.name} (v${b.version})`,
    researchDate: b.created_at.slice(0, 10),
    generatedAt: new Date().toISOString(),
    executiveSummary: `${b.name} for ${b.target_customer || "the target customer"}. ${b.value_proposition} Estimated ${e.reusablePctByHours ?? 0}% of delivery hours reusable; build gross margin ${e.buildGrossMarginPct ?? "n/a"}%; contribution per founder hour ${e.contributionPerFounderHour !== null ? gbp(e.contributionPerFounderHour) : "n/a"} in year one.`,
    keyFindings: [],
    sections: [
      { heading: "Problem", body: b.problem },
      { heading: "Standard scope", body: b.standard_scope, bullets: b.deliverables.map((d) => `Deliverable: ${d}`) },
      { heading: "Components", table: { columns: ["Component", "Type", "Hours"], rows: ((b.components as unknown as BlueprintComponent[]) ?? []).map((c) => [c.name, c.kind, c.hours]) } },
      {
        heading: "Unit economics (estimates)",
        table: {
          columns: ["Metric", "Value"],
          rows: [
            ["Build price", gbp(Number(b.build_price_gbp))],
            ["Monthly retainer", gbp(Number(b.monthly_retainer_gbp))],
            ["Implementation hours", e.totalHours],
            ["Reusable (by hours)", e.reusablePctByHours !== null ? `${e.reusablePctByHours}%` : null],
            ["Estimated delivery time", e.estimatedDeliveryWeeks !== null ? `${e.estimatedDeliveryWeeks} weeks` : null],
            ["Build gross margin", e.buildGrossMarginPct !== null ? `${e.buildGrossMarginPct}%` : null],
            ["Retainer gross margin", e.retainerGrossMarginPct !== null ? `${e.retainerGrossMarginPct}%` : null],
            ["Contribution per founder hour (yr 1)", e.contributionPerFounderHour !== null ? gbp(e.contributionPerFounderHour) : null],
            ["Break-even customers", e.breakEvenCustomers],
            ["Recurring revenue per customer (annual)", gbp(e.annualRecurringRevenuePerCustomer)],
          ],
        },
      },
      { heading: "Technology and integrations", bullets: [...b.technology, ...b.integrations.map((i) => `Integration: ${i}`)] },
      { heading: "Deployment process", body: b.deployment_process },
      { heading: "Data protection", body: b.data_protection || "Not yet documented — complete a DPIA where personal data is processed (UK GDPR)." },
      ...(review ? [{ heading: "Productisation review (AI-assisted)", body: review.summary, bullets: [...(review.standardise ?? []).map((x) => `Standardise: ${x}`), ...(review.automate ?? []).map((x) => `Automate: ${x}`), ...(review.delegate ?? []).map((x) => `Delegate: ${x}`), ...(review.keep_custom ?? []).map((x) => `Keep custom: ${x}`)] }] : []),
    ],
    commercialImplications: [`Expected customer ROI: ${b.expected_customer_roi || "not yet evidenced"}.`],
    risks: [...b.limitations, ...e.warnings],
    nextActions: [{ action: "Validate pricing with at least three target customers before committing development time." }],
    citations: [],
    caveats: ["All economics are estimates derived from blueprint inputs."],
  };
  return saveReport(client, orgId, content, { blueprintId: b.id, opportunityId: b.opportunity_id, userId: args.userId });
}

async function buildValidation(client: Client, orgId: string, args: BuildArgs) {
  if (!args.opportunityId) throw new Error("Select an opportunity");
  const [o] = await opportunityRows(client, [args.opportunityId]);
  if (!o) throw new Error("Opportunity not found");
  const { data: settingsRow } = await client.from("mi_settings").select("*").eq("org_id", orgId).single();
  const settings = parseSettings(settingsRow as never);
  const [{ data: interviews }, { data: proposals }, { data: pilots }, { data: experiments }] = await Promise.all([
    client.from("mi_customer_interviews").select("*").eq("opportunity_id", o.id),
    client.from("mi_commercial_proposals").select("*").eq("opportunity_id", o.id),
    client.from("mi_paid_pilots").select("*").eq("opportunity_id", o.id),
    client.from("mi_validation_experiments").select("*").eq("opportunity_id", o.id),
  ]);
  const g = evaluateGates(
    settings.validation_gates,
    (interviews ?? []) as never,
    (proposals ?? []).map((p) => ({ ...p, deposit_gbp: p.deposit_gbp === null ? null : Number(p.deposit_gbp) })) as never,
    (pilots ?? []).map((p) => ({ ...p, fee_gbp: Number(p.fee_gbp), delivery_cost_gbp: p.delivery_cost_gbp === null ? null : Number(p.delivery_cost_gbp) })) as never,
  );
  // Interview details are summarised without personal contact data.
  const content: ReportContent = {
    type: "commercial_validation",
    title: `${REPORT_TYPES.commercial_validation}: ${o.name}`,
    researchDate: today(),
    generatedAt: new Date().toISOString(),
    executiveSummary: `${g.gates.filter((x) => x.passed).length} of ${g.gates.length} validation gates met. Stage: ${STAGE_LABELS[o.validation_stage as ValidationStage]}. ${g.allPassed ? "Customer evidence meets the configured gates." : "The opportunity is NOT yet commercially validated."}`,
    keyFindings: (interviews ?? []).filter((i) => i.problem_confirmed).slice(0, 10).map((i) => ({ text: `${i.organisation_name}${i.interviewee_role ? ` (${i.interviewee_role})` : ""}: problem confirmed${i.current_spend_gbp ? `; current spend ${gbp(Number(i.current_spend_gbp))}` : ""}; willingness to pay: ${i.willingness_to_pay.replace(/_/g, " ")}.`, basis: "customer_validated" as Basis, citations: [] })),
    sections: [
      { heading: "Validation gates", table: { columns: ["Gate", "Required", "Actual", "Status", "Detail"], rows: g.gates.map((x) => [x.label, x.required, x.actual ?? "Unknown", x.passed ? "Met" : "Not met", x.detail]) } },
      { heading: "Experiments (build–measure–learn)", table: { columns: ["Hypothesis", "Metric", "Status", "Learning"], rows: (experiments ?? []).map((x) => [x.hypothesis, x.success_metric, x.status, x.learning]) } },
      { heading: "Proposals", table: { columns: ["Customer", "Build", "Retainer", "Status", "LOI", "Deposit"], rows: (proposals ?? []).map((p) => [p.customer_name, gbp(p.build_value_gbp), gbp(p.monthly_retainer_gbp), p.status, p.letter_of_intent ? "Yes" : "No", p.deposit_gbp ? gbp(p.deposit_gbp) : null]) } },
      { heading: "Paid pilots", table: { columns: ["Customer", "Fee", "Delivery cost", "Status", "Outcome"], rows: (pilots ?? []).map((p) => [p.customer_name, gbp(p.fee_gbp), gbp(p.delivery_cost_gbp), p.status, p.outcome]) } },
      { heading: "Reasons for rejection", bullets: (proposals ?? []).filter((p) => p.rejection_reason).map((p) => `${p.customer_name}: ${p.rejection_reason}`) },
    ],
    commercialImplications: g.allPassed ? ["Proceed to productisation."] : ["Continue customer discovery before investing in productisation."],
    risks: g.gates.filter((x) => !x.passed).map((x) => `${x.label}: ${x.detail}`),
    nextActions: g.gates.filter((x) => !x.passed).map((x) => ({ action: `Close gap: ${x.label} (${x.actual ?? 0}/${x.required})` })),
    citations: [],
    caveats: ["Gates are configurable starting hypotheses, not universal requirements.", "Contact details are excluded from reports."],
  };
  return saveReport(client, orgId, content, { opportunityId: o.id, marketId: o.market_id, userId: args.userId });
}

export async function buildBriefing(client: Client, orgId: string, args: BuildArgs & { executive?: Partial<ExecutiveOutput> }) {
  const since = new Date(Date.now() - 7 * 86_400_000).toISOString();
  const [{ data: opps }, { data: signals }, { data: alerts }, { data: jobs }] = await Promise.all([
    client.from("mi_opportunities").select("id").eq("org_id", orgId).eq("archived", false),
    client.from("mi_demand_signals").select("id, title, demand_driver, basis, event_date").eq("org_id", orgId).gte("research_timestamp", since).limit(30),
    client.from("mi_alerts").select("title, severity, created_at").eq("org_id", orgId).gte("created_at", since).order("created_at", { ascending: false }).limit(20),
    client.from("mi_research_jobs").select("objective, status, actual_cost_gbp, finished_at").eq("org_id", orgId).gte("created_at", since),
  ]);
  const ranked = await opportunityRows(client, (opps ?? []).map((o) => o.id));
  const book = new CitationBook();
  const sigEv = signals?.length ? (await client.from("mi_demand_signal_evidence").select("signal_id, evidence_id").in("signal_id", signals.map((s) => s.id))).data ?? [] : [];
  await evidenceCitations(client, book, sigEv.map((s) => s.evidence_id));
  const type = args.type === "weekly_briefing" ? "weekly_briefing" : "executive_briefing";
  const top = ranked.slice(0, 10);
  const spend = (jobs ?? []).reduce((s, j) => s + Number(j.actual_cost_gbp ?? 0), 0);
  const content: ReportContent = {
    type,
    title: `${REPORT_TYPES[type]} — ${today()}`,
    researchDate: today(),
    generatedAt: new Date().toISOString(),
    headline: args.executive?.headline,
    executiveSummary:
      args.executive?.executive_summary ??
      `In the last 7 days: ${jobs?.length ?? 0} research job(s) (${(jobs ?? []).filter((j) => j.status === "succeeded").length} completed, £${spend.toFixed(2)} AI/research spend), ${signals?.length ?? 0} new signal(s), ${alerts?.length ?? 0} alert(s). ${ranked.filter((o) => o.classification === "high_priority").length} opportunit${ranked.filter((o) => o.classification === "high_priority").length === 1 ? "y is" : "ies are"} currently high priority; none is validated without customer evidence.`,
    keyFindings: (signals ?? []).slice(0, 8).map((s) => ({ text: s.title, basis: s.basis as Basis, citations: sigEv.filter((e) => e.signal_id === s.id).map((e) => book.get(e.evidence_id)).filter((n): n is number => n !== undefined) })),
    sections: [
      { heading: "Top opportunities", table: opportunityTable(top) },
      { heading: "Upcoming regulatory dates", bullets: (signals ?? []).filter((s) => s.event_date && s.event_date >= today()).map((s) => `${s.event_date}: ${s.title}`) },
      { heading: "Alerts this week", bullets: (alerts ?? []).map((a) => `[${a.severity}] ${a.title}`) },
    ],
    commercialImplications: args.executive?.commercial_implications ?? top.slice(0, 3).map((o) => `${o.name}: ${label(o.classification)} (${o.validation_stage.replace(/_/g, " ")}).`),
    risks: args.executive?.risks_and_uncertainties ?? ranked.filter((o) => (o.evidence_confidence ?? 0) < 30 && (o.user_score ?? o.ai_score ?? 0) >= 65).map((o) => `${o.name} scores well but has weak evidence (${o.evidence_confidence ?? 0}/100).`),
    nextActions: args.executive?.next_actions?.map((a) => ({ action: a.action, rationale: a.rationale, priority: a.priority })) ?? top.filter((o) => ["researched", "shortlisted"].includes(o.validation_stage)).slice(0, 3).map((o) => ({ action: `Start customer discovery for "${o.name}"`, rationale: "Highest-ranked opportunities without customer evidence.", priority: "high" })),
    citations: book.all(),
    caveats: ["Compiled from stored research. Scores are estimates."],
  };
  return saveReport(client, orgId, content, { userId: args.userId });
}
