/**
 * Demo workspace for testing the interface (brief §26).
 *
 * Demo data is kept in a SEPARATE organisation flagged is_demo, every record
 * is prefixed "[DEMO]", and all source URLs use the reserved `.invalid` TLD
 * so demo content can never be mistaken for, or mixed with, real research.
 */
import { randomUUID } from "node:crypto";
import type { AdminClient } from "@/lib/supabase/admin";
import { toJson } from "@/lib/json";
import { rescoreOpportunity } from "@/lib/opportunities/rescore";
import { DEFAULT_THRESHOLDS } from "@/lib/domain/scoring";
import { buildBriefing } from "@/lib/reports/build";

const D = (s: string) => `[DEMO] ${s}`;
const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();

export async function seedDemoWorkspace(admin: AdminClient, ownerUserId: string): Promise<string> {
  const { data: org, error } = await admin
    .from("mi_organisations")
    .insert({ name: "FirstLight AI — Demo data", slug: `demo-${randomUUID().slice(0, 8)}`, is_demo: true })
    .select("id")
    .single();
  if (error || !org) throw new Error(`Could not create demo organisation: ${error?.message}`);
  const orgId = org.id;
  await admin.from("mi_memberships").insert({ org_id: orgId, user_id: ownerUserId, role: "owner" });

  const markets = [
    { key: "acc", name: D("UK accountancy practices (5–30 staff)"), industry: "Accountancy", problem: "Client document collection before deadlines" },
    { key: "clean", name: D("Commercial cleaning contractors"), industry: "Commercial cleaning", problem: "Shift scheduling and site compliance records" },
    { key: "dental", name: D("Independent dental practices"), industry: "Dental practices", problem: "Patient recall and treatment-plan follow-up" },
  ];
  const marketIds: Record<string, string> = {};
  for (const m of markets) {
    const { data: ind } = await admin.from("mi_industries").insert({ org_id: orgId, name: m.industry }).select("id").single();
    const { data: row } = await admin
      .from("mi_markets")
      .insert({ org_id: orgId, name: m.name, industry_id: ind?.id ?? null, problem_focus: m.problem, last_researched_at: daysAgo(3), created_by: ownerUserId })
      .select("id")
      .single();
    marketIds[m.key] = row!.id;
  }

  // Sources and evidence (fictional, clearly labelled).
  const ev = async (market: string, claim: string, category: string, type: "verified_fact" | "reported_claim", sourceType: string, title: string, published: number) => {
    const url = `https://${market}-source-${randomUUID().slice(0, 6)}.demo.invalid/article`;
    const text = `${D(title)}. ${claim}`;
    const { data: src } = await admin
      .from("mi_research_sources")
      .insert({ org_id: orgId, url, url_hash: randomUUID(), domain: new URL(url).hostname, title: D(title), source_type: sourceType as never, adapter: "demo", published_at: daysAgo(published), retrieved_at: daysAgo(3), fetch_status: "fetched", content_text: text, reliability: type === "verified_fact" ? "high" : "medium" })
      .select("id")
      .single();
    const { data: e } = await admin
      .from("mi_evidence")
      .insert({ org_id: orgId, source_id: src!.id, market_id: marketIds[market], claim: D(claim), extract: claim, quote_verified: true, evidence_type: type, category: category as never, confidence: type === "verified_fact" ? "high" : "medium", published_at: daysAgo(published), retrieved_at: daysAgo(3), extracted_by: "Demo seed" })
      .select("id")
      .single();
    return { evidenceId: e!.id, url };
  };

  const accDemand = await ev("acc", "Practice managers describe chasing clients for records as the most time-consuming task in the weeks before filing deadlines.", "customer_pain", "reported_claim", "trade_publication", "Practice survey on deadline workload", 40);
  const accReg = await ev("acc", "Quarterly digital record-keeping obligations extend to additional sole traders and landlords from April.", "regulatory", "verified_fact", "government", "Guidance on digital record-keeping", 60);
  const accLabour = await ev("acc", "Small firms report difficulty recruiting experienced accounts assistants and rely on overtime during peak periods.", "labour", "reported_claim", "news", "Recruitment pressures in small practices", 25);
  const accSupply = await ev("acc", "Owners say general practice-management software requires lengthy configuration that small teams cannot resource.", "supply", "reported_claim", "review_platform", "Software review themes", 90);
  const cleanDemand = await ev("clean", "Contract cleaning firms report rising client demands for evidence of completed tasks and site audits.", "demand", "reported_claim", "trade_publication", "Facilities buyers tighten reporting", 35);
  const cleanSupply = await ev("clean", "Several workforce apps exist but buyers describe them as generic and expensive per user.", "supply", "reported_claim", "review_platform", "Workforce app reviews", 120);
  const dentalDemand = await ev("dental", "Practices report lost revenue from patients who do not book recommended follow-up treatment.", "customer_pain", "reported_claim", "industry_association", "Practice management bulletin", 70);
  const dentalSupply = await ev("dental", "Established dental software vendors already offer automated recall reminders.", "supply", "reported_claim", "company_website", "Vendor product page", 200);

  // Signals
  const signals = [
    { market: "acc", title: D("Deadline-driven document chasing burden"), driver: "process_inefficiency", ev: [accDemand.evidenceId], basis: "reported_claim", url: accDemand.url },
    { market: "acc", title: D("Expansion of quarterly digital record-keeping"), driver: "regulatory_change", ev: [accReg.evidenceId], basis: "verified_fact", url: accReg.url, event: new Date(Date.now() + 140 * 86_400_000).toISOString().slice(0, 10) },
    { market: "acc", title: D("Shortage of experienced accounts assistants"), driver: "labour_shortage", ev: [accLabour.evidenceId], basis: "reported_claim", url: accLabour.url },
    { market: "clean", title: D("Clients demanding proof-of-service reporting"), driver: "increasing_demand", ev: [cleanDemand.evidenceId], basis: "reported_claim", url: cleanDemand.url },
    { market: "dental", title: D("Unbooked follow-up treatment revenue leakage"), driver: "process_inefficiency", ev: [dentalDemand.evidenceId], basis: "reported_claim", url: dentalDemand.url },
  ];
  for (const s of signals) {
    const { data: sig } = await admin
      .from("mi_demand_signals")
      .insert({ org_id: orgId, market_id: marketIds[s.market], title: s.title, description: D("Fictional signal for interface testing."), demand_driver: s.driver as never, basis: s.basis as never, confidence: "medium", source_url: s.url, event_date: s.event ?? null, publication_date: daysAgo(30).slice(0, 10), research_timestamp: daysAgo(3), industry: markets.find((m) => m.key === s.market)!.industry })
      .select("id")
      .single();
    await admin.from("mi_demand_signal_evidence").insert(s.ev.map((evidence_id) => ({ signal_id: sig!.id, evidence_id, org_id: orgId })));
  }

  // Competitors and supply assessments
  const comp = async (market: string, name: string, type: string, offering: string, evId: string, relevance: number) => {
    const { data: c } = await admin
      .from("mi_competitors")
      .insert({ org_id: orgId, name: D(name), competitor_type: type as never, offering: D(offering), target_industries: [markets.find((m) => m.key === market)!.industry], geographic_coverage: "UK", strengths: ["[DEMO] Established brand"], weaknesses: ["[DEMO] Generic, not specialised"], last_verified_at: daysAgo(3) })
      .select("id")
      .single();
    await admin.from("mi_market_competitors").insert({ market_id: marketIds[market], competitor_id: c!.id, org_id: orgId, relevance, evidence_ids: [evId] });
  };
  await comp("acc", "Generic Practice Suite", "software", "All-in-one practice management platform", accSupply.evidenceId, 5);
  await comp("acc", "Outsourced Bookkeeping Co", "outsourcer", "Offshore bookkeeping and admin", accSupply.evidenceId, 4);
  await comp("clean", "ShiftApp", "software", "Workforce scheduling app", cleanSupply.evidenceId, 6);
  await comp("dental", "DentalCloud", "software", "Dental practice software with recall reminders", dentalSupply.evidenceId, 8);
  const assess = [
    { market: "acc", cls: "potentially_underserved", rationale: "Generic software exists, but evidence suggests small practices lack done-for-you implementation.", ev: [accSupply.evidenceId] },
    { market: "clean", cls: "competitively_balanced", rationale: "Several generic apps; differentiation would rely on service.", ev: [cleanSupply.evidenceId] },
    { market: "dental", cls: "oversupplied", rationale: "Established vendors already provide recall automation.", ev: [dentalSupply.evidenceId] },
  ];
  for (const a of assess) {
    await admin.from("mi_competitor_assessments").insert({ org_id: orgId, market_id: marketIds[a.market], suppliers_identified: 1, classification: a.cls as never, rationale: D(a.rationale), caveats: ["[DEMO] Fictional assessment for interface testing."], evidence_ids: a.ev, relevance_score: 5, specialisation_score: 4, satisfaction_score: null, accessibility_score: null, pricing_transparency_score: 3, delivery_evidence_score: null });
  }
  await admin.from("mi_pestle_assessments").insert([
    { org_id: orgId, market_id: marketIds.acc, factor: "legal", title: D("Digital record-keeping rules"), description: D("Regulation increases administrative workload."), impact: "positive", magnitude: 7, basis: "verified_fact", evidence_ids: [accReg.evidenceId] },
    { org_id: orgId, market_id: marketIds.acc, factor: "economic", title: D("Wage pressure for admin staff"), description: D("Inference from recruitment difficulty."), impact: "positive", magnitude: 5, basis: "ai_inference", evidence_ids: [] },
  ]);
  await admin.from("mi_five_forces_assessments").insert([
    { org_id: orgId, market_id: marketIds.acc, force: "competitive_rivalry", intensity: 4, rationale: D("Generic suppliers, few specialists."), basis: "reported_claim", evidence_ids: [accSupply.evidenceId] },
    { org_id: orgId, market_id: marketIds.acc, force: "buyer_power", intensity: 5, rationale: D("Many small buyers; price sensitive."), basis: "ai_inference", evidence_ids: [] },
  ]);

  // Opportunities
  const opps = [
    {
      market: "acc", name: "Automated client document collection and admin triage for UK accountancy practices with 5–30 employees", industry: "Accountancy",
      target: "UK accountancy practices with 5–30 employees", problem: "Staff spend many hours before each deadline chasing and sorting client records by email.",
      ease: 7, money: 7.5, profit: 78000, build: 6500, retainer: 650, stage: "customer_discovery", verdict: "weakened",
      scores: { customer_demand: [8, [accDemand.evidenceId]], competitor_gap: [6, [accSupply.evidenceId]], willingness_to_pay: [null, []], ease_of_delivery: [7, []], repeatability: [8, []], market_growth: [7, [accReg.evidenceId]], recurring_revenue: [7, []] },
      ev: [accDemand.evidenceId, accReg.evidenceId, accLabour.evidenceId, accSupply.evidenceId],
    },
    {
      market: "clean", name: "Proof-of-service reporting and site compliance logs for UK commercial cleaning contractors with 20–200 cleaners", industry: "Commercial cleaning",
      target: "UK commercial cleaning contractors with 20–200 cleaners", problem: "Supervisors compile site audit evidence manually to satisfy facilities managers.",
      ease: 6, money: 5.5, profit: 42000, build: 5000, retainer: 450, stage: "shortlisted", verdict: "survives",
      scores: { customer_demand: [6, [cleanDemand.evidenceId]], competitor_gap: [4, [cleanSupply.evidenceId]], willingness_to_pay: [5, [cleanDemand.evidenceId]], ease_of_delivery: [6, []], repeatability: [7, []], market_growth: [null, []], recurring_revenue: [6, []] },
      ev: [cleanDemand.evidenceId, cleanSupply.evidenceId],
    },
    {
      market: "dental", name: "Treatment-plan follow-up automation for independent UK dental practices with 2–6 dentists", industry: "Dental practices",
      target: "Independent UK dental practices with 2–6 dentists", problem: "Recommended treatment goes unbooked because follow-up is manual and inconsistent.",
      ease: 4, money: 4, profit: 15000, build: 3500, retainer: 250, stage: "rejected", verdict: "refuted",
      scores: { customer_demand: [6, [dentalDemand.evidenceId]], competitor_gap: [2, [dentalSupply.evidenceId]], willingness_to_pay: [null, []], ease_of_delivery: [5, []], repeatability: [6, []], market_growth: [null, []], recurring_revenue: [5, []] },
      ev: [dentalDemand.evidenceId, dentalSupply.evidenceId],
    },
  ] as const;

  for (const o of opps) {
    const { data: row } = await admin
      .from("mi_opportunities")
      .insert({
        org_id: orgId, market_id: marketIds[o.market], name: D(o.name), industry: o.industry, target_customer: o.target, customer_problem: D(o.problem),
        current_workaround: "[DEMO] Email reminders and spreadsheets", demand_summary: D("Fictional demand summary."), supply_gap_summary: D("Fictional supply-gap summary."),
        proposed_solution: D("Productised intake and triage system with managed support."), regulatory_considerations: "[DEMO] UK GDPR: client financial data.",
        suggested_build_price_gbp: o.build, suggested_retainer_gbp: o.retainer, pricing_rationale: "[DEMO] Financial estimate.", delivery_effort: "Medium", delivery_hours_estimate: 35,
        recurring_revenue_potential: "[DEMO] Monthly managed support", key_assumptions: ["[DEMO] Practices will pay for implementation"], risks: ["[DEMO] Incumbent adds the feature"],
        competing_explanations: toJson([{ explanation: "[DEMO] Demand may be lower than it appears", likelihood: "medium", how_to_test: "[DEMO] 10 discovery interviews" }]),
        recommended_validation: ["[DEMO] Ten customer discovery conversations", "[DEMO] Paid pilot with one practice"],
        ease_score: o.ease, money_score: o.money, annual_profit_potential_gbp: o.profit, founder_hours_estimate: 30, required_capital_gbp: 2000,
        validation_stage: o.stage, red_team_verdict: o.verdict,
      })
      .select("id")
      .single();
    const oppId = row!.id;
    await admin.from("mi_opportunity_evidence").insert(o.ev.map((evidence_id) => ({ opportunity_id: oppId, evidence_id, org_id: orgId, role: "support" })));
    await admin.from("mi_opportunity_scores").insert(
      Object.entries(o.scores).map(([key, [score, ids]]) => ({ org_id: orgId, opportunity_id: oppId, criterion_key: key, ai_score: score as number | null, rationale: score === null ? "[DEMO] Insufficient evidence" : "[DEMO] Fictional rationale", evidence_ids: ids as unknown as string[], confidence: "medium" as const })),
    );
    await admin.from("mi_critical_reviews").insert({ org_id: orgId, opportunity_id: oppId, verdict: o.verdict, summary: D("Fictional red-team review."), challenges: toJson([{ claim: "[DEMO] Supply gap", challenge: "[DEMO] Incumbents may serve this adequately", severity: "medium" }]), disconfirming_tests: ["[DEMO] Ask practices what they pay today"] });
    await rescoreOpportunity(admin, orgId, oppId, DEFAULT_THRESHOLDS);
    if (o.market === "acc") {
      await admin.from("mi_customer_interviews").insert([
        { org_id: orgId, opportunity_id: oppId, organisation_name: "[DEMO] Practice A", interviewee_role: "Practice Manager", problem_confirmed: true, problem_severity: 8, current_spend_gbp: 2400, willingness_to_pay: "strong_interest", consent_recorded: true, notes: "[DEMO] Fictional interview" },
        { org_id: orgId, opportunity_id: oppId, organisation_name: "[DEMO] Practice B", interviewee_role: "Partner", problem_confirmed: true, problem_severity: 6, willingness_to_pay: "verbal_interest", consent_recorded: true, notes: "[DEMO] Fictional interview" },
        { org_id: orgId, opportunity_id: oppId, organisation_name: "[DEMO] Practice C", interviewee_role: "Director", problem_confirmed: false, willingness_to_pay: "none", consent_recorded: true, notes: "[DEMO] Uses existing software successfully" },
      ]);
      await admin.from("mi_validation_experiments").insert({ org_id: orgId, opportunity_id: oppId, kind: "customer_discovery", hypothesis: "[DEMO] Practices with 5–30 staff lose 5+ hours/week to document chasing", success_metric: "[DEMO] 5 of 10 confirm", status: "running" });
      await admin.from("mi_product_blueprints").insert({
        org_id: orgId, opportunity_id: oppId, name: "[DEMO] Practice Document Autopilot", target_customer: o.target, problem: D(o.problem), value_proposition: "[DEMO] Cut deadline admin with automated collection and triage.",
        components: toJson([{ name: "Client portal", kind: "standard", hours: 10 }, { name: "Triage rules", kind: "standard", hours: 8 }, { name: "Practice software integration", kind: "custom", hours: 8 }, { name: "Training", kind: "standard", hours: 4 }]),
        build_price_gbp: 6500, monthly_retainer_gbp: 650, operating_cost_monthly_gbp: 60, support_hours_monthly: 3, development_cost_gbp: 8000, change_note: "[DEMO] Initial version",
      });
    }
  }
  await admin.from("mi_alerts").insert([
    { org_id: orgId, kind: "new_regulation", severity: "warning", title: D("Regulatory deadline approaching for accountancy market"), dedupe_key: `demo-reg-${randomUUID()}`, market_id: marketIds.acc },
    { org_id: orgId, kind: "competitor_entry", severity: "info", title: D("New supplier identified: ShiftApp"), dedupe_key: `demo-comp-${randomUUID()}`, market_id: marketIds.clean },
  ]);
  await buildBriefing(admin, orgId, { type: "executive_briefing" });
  await admin.from("mi_profiles").update({ active_org_id: orgId }).eq("user_id", ownerUserId);
  return orgId;
}
