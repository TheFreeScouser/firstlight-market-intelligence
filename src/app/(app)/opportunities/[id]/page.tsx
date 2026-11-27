import Link from "next/link";
import { notFound } from "next/navigation";
import { CheckCircle2, Download, ExternalLink, FileText, Package } from "lucide-react";
import { requireSession, canWrite } from "@/lib/auth";
import { createUserClient } from "@/lib/supabase/server";
import { getOrgSettings } from "@/lib/org-data";
import { computeWeightedScore } from "@/lib/domain/scoring";
import { evidenceConfidence, type EvidenceType } from "@/lib/domain/evidence";
import { QUADRANT_LABELS, quadrantOf } from "@/lib/domain/matrix";
import { loadCriteria, loadOpportunityEvidence } from "@/lib/opportunities/rescore";
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Notice, PageHeader, Stat, Table, TD, TH, THead, TR } from "@/components/ui/primitives";
import { Expandable } from "@/components/ui/interactive";
import { ClassificationBadge, ConfidenceBadge, ConfidenceMeter, EvidenceTypeBadge, FreshnessBadge, ScoreValue, StageBadge, VerdictBadge } from "@/components/common/badges";
import { GenerateReportButton } from "@/components/common/generate-report";
import { formatDate, formatGbp, humanise, INSUFFICIENT } from "@/lib/utils";
import { MatrixAdjust, NoteForm, ScoreAdjust, StageControl } from "./client";

function Row({ label, value, basis }: { label: string; value: React.ReactNode; basis?: EvidenceType }) {
  const empty = value === null || value === undefined || value === "";
  return (
    <div className="grid grid-cols-[180px_minmax(0,1fr)] gap-3 border-b border-border py-2 text-sm last:border-0">
      <div className="text-xs font-medium text-muted">{label}</div>
      <div className="flex flex-wrap items-start gap-2">
        <span className={empty ? "text-muted" : ""}>{empty ? INSUFFICIENT : value}</span>
        {!empty && basis ? <EvidenceTypeBadge type={basis} /> : null}
      </div>
    </div>
  );
}

export default async function OpportunityPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const s = await requireSession();
  const supabase = await createUserClient();
  const { data: o } = await supabase.from("mi_opportunities").select("*, mi_markets(id, name)").eq("id", id).eq("org_id", s.org.id).maybeSingle();
  if (!o) notFound();
  const settings = await getOrgSettings(s.org.id);
  const [criteria, linked, { data: scores }, { data: reviews }, { data: history }, { data: events }, { data: signals }, { data: blueprints }] = await Promise.all([
    loadCriteria(supabase, s.org.id),
    loadOpportunityEvidence(supabase, id),
    supabase.from("mi_opportunity_scores").select("*").eq("opportunity_id", id),
    supabase.from("mi_critical_reviews").select("*").eq("opportunity_id", id).order("created_at", { ascending: false }),
    supabase.from("mi_score_history").select("*").eq("opportunity_id", id).order("created_at", { ascending: false }).limit(50),
    supabase.from("mi_opportunity_events").select("*").eq("opportunity_id", id).order("created_at", { ascending: false }).limit(50),
    supabase.from("mi_opportunity_signals").select("mi_demand_signals(id, title, demand_driver, confidence, basis, event_date, source_url)").eq("opportunity_id", id),
    supabase.from("mi_product_blueprints").select("id, name, version").eq("opportunity_id", id).order("version", { ascending: false }),
  ]);
  const scoreInput = (scores ?? []).map((x) => ({ key: x.criterion_key, ai: x.ai_score === null ? null : Number(x.ai_score), user: x.user_score === null ? null : Number(x.user_score) }));
  const effective = computeWeightedScore(criteria, scoreInput, "effective");
  const ai = computeWeightedScore(criteria, scoreInput, "ai");
  const conf = evidenceConfidence(
    linked.map(({ evidence: e }) => ({
      evidenceType: e.evidence_type,
      reliability: e.mi_research_sources?.reliability,
      confidence: e.confidence,
      quoteVerified: e.quote_verified,
      publishedAt: e.published_at ?? e.mi_research_sources?.published_at,
      retrievedAt: e.retrieved_at,
      domain: e.mi_research_sources?.domain,
    })),
  );
  const evidenceById = new Map(linked.map((l) => [l.evidence.id, l]));
  const scoreByKey = new Map((scores ?? []).map((x) => [x.criterion_key, x]));
  const writer = canWrite(s.role);
  const explanations = (o.competing_explanations as { explanation: string; likelihood: string; how_to_test: string }[]) ?? [];
  const latestReview = reviews?.[0];
  const market = o.mi_markets as unknown as { id: string; name: string } | null;
  const weakButHigh = (effective.total ?? 0) >= settings.scoring.investigate && conf.score < 30;

  return (
    <>
      <PageHeader
        title={o.name}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <ClassificationBadge value={o.classification} />
            <StageBadge stage={o.validation_stage} />
            <VerdictBadge value={o.red_team_verdict} />
            {market ? <Link href={`/markets/${market.id}`} className="text-xs text-accent">{market.name}</Link> : null}
            <span className="text-xs text-muted">Researched {formatDate(o.created_at)}</span>
          </span>
        }
        actions={
          <>
            <GenerateReportButton type="opportunity_assessment" opportunityId={o.id} label="Assessment report" />
            <Button variant="outline" asChild><a href={`/api/integrations/outreach/icp/${o.id}?format=json`}><Download />ICP (JSON)</a></Button>
            <Button variant="outline" asChild><a href={`/api/integrations/outreach/icp/${o.id}?format=csv`}><Download />ICP (CSV)</a></Button>
            {writer ? <Button variant="accent" asChild><Link href={`/products/new?opportunity=${o.id}`}><Package />Create product blueprint</Link></Button> : null}
          </>
        }
      />

      {weakButHigh ? (
        <Notice tone="warning" className="mb-4">
          This opportunity scores well but its evidence is weak ({conf.score.toFixed(0)}/100). Treat it as an opportunity requiring investigation, not a proven business opportunity.
        </Notice>
      ) : null}

      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Stat
          label="Score (effective)"
          value={<ScoreValue score={effective.total} />}
          sub={effective.total !== null ? `Range ${effective.rangeLow}–${effective.rangeHigh} · ${effective.coverage}% evidenced` : "No criteria scored"}
        />
        <Stat label="AI-estimated score" value={<ScoreValue score={ai.total} />} sub={`${ai.coverage}% coverage`} />
        <Stat label="User-adjusted score" value={o.user_score !== null ? <ScoreValue score={o.user_score} /> : "—"} sub={o.user_score !== null ? "Includes your adjustments" : "No adjustments"} />
        <Stat label="Evidence confidence" value={`${conf.score.toFixed(0)}/100`} sub={`${humanise(conf.label)} · ${linked.length} linked records`} />
        <Stat label="Validation status" value={<StageBadge stage={o.validation_stage} />} sub="Driven by customer evidence, not score" />
        <Stat
          label="Matrix position (estimate)"
          value={o.ease_score !== null && o.money_score !== null ? <span className="text-sm">{QUADRANT_LABELS[quadrantOf(Number(o.ease_score), Number(o.money_score))]}</span> : <span className="text-xs text-muted">{INSUFFICIENT}</span>}
          sub={<span className="flex items-center gap-1">Ease {o.ease_score ?? "?"} · Money {o.money_score ?? "?"}{writer ? <MatrixAdjust opportunityId={o.id} ease={o.ease_score === null ? null : Number(o.ease_score)} money={o.money_score === null ? null : Number(o.money_score)} profit={o.annual_profit_potential_gbp === null ? null : Number(o.annual_profit_potential_gbp)} /> : null}</span>}
        />
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="flex min-w-0 flex-col gap-4">
          <Card>
            <CardHeader><CardTitle>Opportunity profile</CardTitle></CardHeader>
            <CardContent className="py-1">
              <Row label="Industry" value={o.industry} />
              <Row label="Geography" value={o.geography} />
              <Row label="Target customer" value={o.target_customer} basis="ai_inference" />
              <Row label="Customer problem" value={o.customer_problem} basis="ai_inference" />
              <Row label="Current solution / workaround" value={o.current_workaround} basis="ai_inference" />
              <Row label="Estimated cost of problem" value={o.problem_cost_estimate} basis="financial_estimate" />
              <Row label="Demand evidence (summary)" value={o.demand_summary} basis="ai_inference" />
              <Row label="Supplier-gap evidence (summary)" value={o.supply_gap_summary} basis="ai_inference" />
              <Row label="Proposed commercial solution" value={o.proposed_solution} basis="ai_inference" />
              <Row label="Regulatory considerations" value={o.regulatory_considerations} basis="ai_inference" />
              <Row
                label="Suggested pricing"
                value={o.suggested_build_price_gbp !== null ? `${formatGbp(o.suggested_build_price_gbp)} build${o.suggested_retainer_gbp !== null ? ` + ${formatGbp(o.suggested_retainer_gbp)}/month` : ""}` : null}
                basis="financial_estimate"
              />
              {o.pricing_rationale ? <p className="pb-2 pl-[192px] text-xs text-muted">{o.pricing_rationale}</p> : null}
              <Row label="Estimated delivery effort" value={o.delivery_effort ? `${o.delivery_effort}${o.delivery_hours_estimate ? ` (~${o.delivery_hours_estimate}h)` : ""}` : null} basis="financial_estimate" />
              <Row label="Recurring revenue potential" value={o.recurring_revenue_potential} basis="ai_inference" />
              <Row label="Market size estimate" value={o.market_size_estimate ? `${o.market_size_estimate} — basis: ${o.market_size_basis}` : null} basis="financial_estimate" />
              <Row label="Annual profit potential" value={o.annual_profit_potential_gbp !== null ? formatGbp(o.annual_profit_potential_gbp) : null} basis="financial_estimate" />
              <Row label="Required capital" value={o.required_capital_gbp !== null ? formatGbp(o.required_capital_gbp) : null} basis="financial_estimate" />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div>
                <CardTitle>Market Opportunity Index</CardTitle>
                <p className="text-xs text-muted">Unknown criteria stay unknown. Total computed over evidenced criteria; range shows unknowns at 0 and 10.</p>
              </div>
              <Link href="/settings?tab=scoring" className="text-xs text-accent">Edit weights</Link>
            </CardHeader>
            <Table>
              <THead><tr><TH>Criterion</TH><TH className="text-right">Weight</TH><TH className="text-right">AI</TH><TH className="text-right">User</TH><TH className="text-right">Points</TH><TH>Rationale & evidence</TH><TH /></tr></THead>
              <tbody>
                {effective.breakdown.map((b) => {
                  const row = scoreByKey.get(b.key);
                  return (
                    <TR key={b.key}>
                      <TD className="font-medium">{b.label}</TD>
                      <TD className="text-right tabular text-muted">{(b.share * 100).toFixed(0)}%</TD>
                      <TD className="text-right tabular">{row?.ai_score ?? <span className="text-xs text-muted">Unknown</span>}</TD>
                      <TD className="text-right tabular">{row?.user_score ?? "—"}</TD>
                      <TD className="text-right tabular">{b.contribution ?? "—"}</TD>
                      <TD className="max-w-md text-xs">
                        <div>{row?.rationale ?? <span className="text-muted">{INSUFFICIENT}</span>}</div>
                        {row?.user_rationale ? <div className="mt-1 text-accent">Your note: {row.user_rationale}</div> : null}
                        {(row?.evidence_ids ?? []).length > 0 ? (
                          <div className="mt-1 flex flex-wrap gap-1">
                            {row!.evidence_ids.map((eid, i) => {
                              const ev = evidenceById.get(eid)?.evidence;
                              return (
                                <a key={eid} href={`#ev-${eid}`} className="rounded bg-surface-2 px-1 text-[10px] text-muted hover:text-accent" title={ev?.claim}>
                                  E{i + 1}
                                </a>
                              );
                            })}
                          </div>
                        ) : null}
                      </TD>
                      <TD>{writer ? <ScoreAdjust opportunityId={o.id} criterionKey={b.key} label={b.label} current={row?.user_score === null || row?.user_score === undefined ? null : Number(row.user_score)} /> : null}</TD>
                    </TR>
                  );
                })}
              </tbody>
            </Table>
          </Card>

          <Card>
            <CardHeader>
              <div>
                <CardTitle>Supporting evidence</CardTitle>
                <p className="text-xs text-muted">Extracts are verbatim from the retrieved source and verified against it.</p>
              </div>
              <span className="text-xs text-muted">{conf.explanation[0]}</span>
            </CardHeader>
            <CardContent className="flex flex-col gap-2">
              {linked.length === 0 ? <p className="text-sm text-muted">{INSUFFICIENT}: no evidence records are linked.</p> : null}
              {linked.map(({ evidence: e, role }) => (
                <div key={e.id} id={`ev-${e.id}`} className="rounded-md border border-border p-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <EvidenceTypeBadge type={e.evidence_type} />
                    <Badge tone="neutral">{humanise(role)}</Badge>
                    <Badge tone="neutral">{humanise(e.category)}</Badge>
                    <ConfidenceBadge level={e.confidence} label="Confidence" />
                    <FreshnessBadge date={e.published_at ?? e.mi_research_sources?.published_at} />
                    {e.quote_verified ? <Badge tone="positive"><CheckCircle2 className="size-3" />Quote verified</Badge> : <Badge tone="warning">Quote not verified</Badge>}
                  </div>
                  <p className="mt-2 text-sm">{e.claim}</p>
                  {e.extract ? <blockquote className="mt-1.5 border-l-2 border-gold pl-2 text-xs italic text-muted">“{e.extract}”</blockquote> : null}
                  {e.mi_research_sources ? (
                    <a href={e.mi_research_sources.url} target="_blank" rel="noopener noreferrer nofollow" className="mt-1.5 inline-flex items-center gap-1 text-xs text-accent">
                      <ExternalLink className="size-3" />{e.mi_research_sources.title ?? e.mi_research_sources.domain}
                      <span className="text-muted">· {e.mi_research_sources.domain} · retrieved {formatDate(e.retrieved_at)}</span>
                    </a>
                  ) : null}
                </div>
              ))}
            </CardContent>
          </Card>

          {(signals ?? []).length > 0 ? (
            <Card>
              <CardHeader><CardTitle>Related demand signals</CardTitle></CardHeader>
              <Table>
                <THead><tr><TH>Signal</TH><TH>Driver</TH><TH>Basis</TH><TH>Event date</TH></tr></THead>
                <tbody>
                  {(signals ?? []).map((r) => {
                    const sig = r.mi_demand_signals as unknown as { id: string; title: string; demand_driver: string; basis: string; event_date: string | null };
                    return (
                      <TR key={sig.id}>
                        <TD>{sig.title}</TD>
                        <TD className="text-xs text-muted">{humanise(sig.demand_driver)}</TD>
                        <TD><EvidenceTypeBadge type={sig.basis} /></TD>
                        <TD className="text-xs">{sig.event_date ?? "—"}</TD>
                      </TR>
                    );
                  })}
                </tbody>
              </Table>
            </Card>
          ) : null}
        </div>

        <div className="flex flex-col gap-4">
          <Card>
            <CardHeader><CardTitle>Validation</CardTitle><Link href={`/validation/${o.id}`} className="text-xs text-accent">Open workspace →</Link></CardHeader>
            <CardContent className="flex flex-col gap-3">
              {writer ? <StageControl opportunityId={o.id} stage={o.validation_stage} /> : null}
              <div>
                <div className="mb-1 text-xs font-medium text-muted">Recommended validation activities</div>
                <ul className="list-disc space-y-1 pl-4 text-sm">{o.recommended_validation.map((v, i) => <li key={i}>{v}</li>)}</ul>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>Critical review (red team)</CardTitle><VerdictBadge value={latestReview?.verdict} /></CardHeader>
            <CardContent className="flex flex-col gap-2 text-sm">
              {latestReview ? (
                <>
                  <p>{latestReview.summary}</p>
                  {((latestReview.challenges as { claim: string; challenge: string; severity: string }[]) ?? []).map((c, i) => (
                    <div key={i} className="rounded border border-border p-2 text-xs">
                      <div className="flex items-center gap-1.5"><ConfidenceBadge level={c.severity} label="Severity" /><span className="font-medium">{c.claim}</span></div>
                      <p className="mt-1 text-muted">{c.challenge}</p>
                    </div>
                  ))}
                  {latestReview.disconfirming_tests.length > 0 ? (
                    <div>
                      <div className="mb-1 text-xs font-medium text-muted">Tests that could disprove it</div>
                      <ul className="list-disc space-y-0.5 pl-4 text-xs">{latestReview.disconfirming_tests.map((t, i) => <li key={i}>{t}</li>)}</ul>
                    </div>
                  ) : null}
                </>
              ) : (
                <p className="text-muted">Not yet reviewed.</p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>Why might this gap exist?</CardTitle></CardHeader>
            <CardContent className="flex flex-col gap-2">
              {explanations.length === 0 ? <p className="text-sm text-muted">None recorded.</p> : null}
              {explanations.map((e, i) => (
                <div key={i} className="text-sm">
                  <div className="flex items-start gap-2"><ConfidenceBadge level={e.likelihood} label="Likelihood" /><span>{e.explanation}</span></div>
                  <p className="mt-0.5 pl-1 text-xs text-muted">Test: {e.how_to_test}</p>
                </div>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>Assumptions & risks</CardTitle></CardHeader>
            <CardContent className="flex flex-col gap-3 text-sm">
              <div>
                <div className="mb-1 flex items-center gap-1.5 text-xs font-medium text-muted">Key assumptions <EvidenceTypeBadge type="unverified_assumption" /></div>
                <ul className="list-disc space-y-0.5 pl-4">{o.key_assumptions.map((a, i) => <li key={i}>{a}</li>)}</ul>
              </div>
              <div>
                <div className="mb-1 text-xs font-medium text-muted">Risks</div>
                <ul className="list-disc space-y-0.5 pl-4">{o.risks.map((a, i) => <li key={i}>{a}</li>)}</ul>
              </div>
            </CardContent>
          </Card>

          {(blueprints ?? []).length > 0 ? (
            <Card>
              <CardHeader><CardTitle>Product blueprints</CardTitle></CardHeader>
              <CardContent className="flex flex-col gap-1 text-sm">
                {blueprints!.map((b) => <Link key={b.id} href={`/products/${b.id}`} className="flex items-center gap-1.5 hover:text-accent"><FileText className="size-3.5" />{b.name} (v{b.version})</Link>)}
              </CardContent>
            </Card>
          ) : null}

          <Expandable title="Score audit trail" meta={<span className="text-xs text-muted">{history?.length ?? 0}</span>}>
            <div className="flex flex-col gap-1 text-xs">
              {(history ?? []).map((h) => (
                <div key={h.id} className="flex gap-2 border-b border-border py-1 last:border-0">
                  <span className="shrink-0 text-muted">{formatDate(h.created_at, true)}</span>
                  <span className="flex-1">
                    <span className="font-medium">{h.criterion_key ? humanise(h.criterion_key) : humanise(h.field)}</span> {humanise(h.field)}: {h.old_value ?? "∅"} → {h.new_value ?? "∅"} <Badge tone="neutral">{h.source}</Badge>
                    {h.reason ? <div className="text-muted">{h.reason}</div> : null}
                  </span>
                </div>
              ))}
            </div>
          </Expandable>

          <Expandable title="Timeline & notes" defaultOpen meta={<span className="text-xs text-muted">{events?.length ?? 0}</span>}>
            <div className="flex flex-col gap-2">
              {writer ? <NoteForm opportunityId={o.id} /> : null}
              {(events ?? []).map((e) => (
                <div key={e.id} className="text-xs">
                  <span className="text-muted">{formatDate(e.created_at, true)} · </span>
                  {e.kind === "stage_change" ? <>Stage: {humanise(e.from_stage)} → {humanise(e.to_stage)}</> : e.note}
                </div>
              ))}
            </div>
          </Expandable>
          <div className="text-xs text-muted"><ConfidenceMeter value={conf.score} /> {conf.explanation.slice(1).join(" ")}</div>
        </div>
      </div>
    </>
  );
}
