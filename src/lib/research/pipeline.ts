/**
 * Research pipeline orchestration. A job is a sequence of named steps;
 * completed steps are recorded in job.state so a job resumes exactly where
 * it stopped (timeout, crash, budget pause).
 */
import type { RunContext } from "./context";
import { stepDiscover, stepExtract, stepFetch, stepPlan } from "./steps/gather";
import { stepAssessment, stepCompetition, stepDemand, stepRegulatory } from "./steps/analyse";
import { stepCommercial, stepExecutive, stepFinalise, stepOpportunities, stepRedTeam } from "./steps/synthesise";
import { stepBriefing, stepProductisationReview, stepRecalculate, stepStaleness, stepWatchAlerts } from "./steps/maintenance";

export type StepResult = void | "done" | "yield";
export type StepFn = (ctx: RunContext, deadline: number) => Promise<StepResult>;

export interface StepDef {
  name: string;
  label: string;
  agent: string;
  run: StepFn;
}

const S = {
  plan: { name: "plan", label: "Planning research", agent: "Market Scout", run: stepPlan },
  discover: { name: "discover", label: "Discovering sources", agent: "Source adapters", run: stepDiscover },
  fetch: { name: "fetch", label: "Reading sources", agent: "Fetcher", run: stepFetch },
  extract: { name: "extract", label: "Extracting evidence", agent: "Evidence Extractor", run: stepExtract },
  demand: { name: "demand", label: "Analysing demand", agent: "Demand Analyst", run: stepDemand },
  regulatory: { name: "regulatory", label: "Regulatory intelligence", agent: "Regulatory Intelligence", run: stepRegulatory },
  competition: { name: "competition", label: "Analysing competitors", agent: "Competition Analyst", run: stepCompetition },
  assessment: { name: "assessment", label: "PESTLE & Five Forces", agent: "Market Scout", run: stepAssessment },
  opportunities: { name: "opportunities", label: "Discovering opportunities", agent: "Opportunity Analyst", run: stepOpportunities },
  commercial: { name: "commercial", label: "Commercial analysis", agent: "Commercial Analyst", run: stepCommercial },
  red_team: { name: "red_team", label: "Critical review", agent: "Critical Review", run: stepRedTeam },
  finalise: { name: "finalise", label: "Scoring", agent: "Scoring engine", run: stepFinalise },
  executive: { name: "executive", label: "Executive briefing", agent: "Executive Analyst", run: stepExecutive },
  watch_alerts: { name: "watch_alerts", label: "Checking watchlists", agent: "Alerts", run: stepWatchAlerts },
  recalculate: { name: "recalculate", label: "Recalculating rankings", agent: "Scoring engine", run: stepRecalculate },
  briefing: { name: "briefing", label: "Weekly briefing", agent: "Executive Analyst", run: stepBriefing },
  staleness: { name: "staleness", label: "Checking freshness", agent: "Alerts", run: stepStaleness },
  productisation: { name: "productisation", label: "Productisation review", agent: "Productisation Agent", run: stepProductisationReview },
} satisfies Record<string, StepDef>;

export const STEPS_BY_KIND: Record<string, StepDef[]> = {
  market_research: [S.plan, S.discover, S.fetch, S.extract, S.demand, S.regulatory, S.competition, S.assessment, S.opportunities, S.commercial, S.red_team, S.finalise, S.executive],
  monitor: [S.plan, S.discover, S.fetch, S.extract, S.demand, S.regulatory, S.watch_alerts],
  competitor_refresh: [S.plan, S.discover, S.fetch, S.extract, S.competition, S.watch_alerts],
  recalculate: [S.recalculate],
  briefing: [S.briefing],
  staleness_check: [S.staleness],
  productisation_review: [S.productisation],
};

export function stepsFor(kind: string): StepDef[] {
  return STEPS_BY_KIND[kind] ?? STEPS_BY_KIND.market_research;
}

export function progressFor(kind: string, completed: string[]): number {
  const steps = stepsFor(kind);
  return Math.round((steps.filter((s) => completed.includes(s.name)).length / steps.length) * 100);
}
