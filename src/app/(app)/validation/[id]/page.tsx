import Link from "next/link";
import { notFound } from "next/navigation";
import { CheckCircle2, XCircle } from "lucide-react";
import { requireSession, canWrite } from "@/lib/auth";
import { createUserClient } from "@/lib/supabase/server";
import { getOrgSettings } from "@/lib/org-data";
import { evaluateGates, interviewQuestions } from "@/lib/domain/validation";
import { Badge, Card, CardContent, CardHeader, CardTitle, Notice, PageHeader, Table, TD, TH, THead, TR } from "@/components/ui/primitives";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/interactive";
import { StageBadge } from "@/components/common/badges";
import { GenerateReportButton } from "@/components/common/generate-report";
import { formatDate, formatGbp, humanise } from "@/lib/utils";
import { StageControl } from "../../opportunities/[id]/client";
import { DeleteRecord, EXPERIMENT_FIELDS, INTERVIEW_FIELDS, PILOT_FIELDS, PROPOSAL_FIELDS, RecordDialog } from "./forms";

const yn = (v: boolean | null) => (v === true ? "Yes" : v === false ? "No" : "—");

export default async function ValidationWorkspace({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const s = await requireSession();
  const supabase = await createUserClient();
  const { data: o } = await supabase.from("mi_opportunities").select("id, name, target_customer, customer_problem, current_workaround, validation_stage").eq("id", id).eq("org_id", s.org.id).maybeSingle();
  if (!o) notFound();
  const settings = await getOrgSettings(s.org.id);
  const [{ data: interviews }, { data: experiments }, { data: proposals }, { data: pilots }] = await Promise.all([
    supabase.from("mi_customer_interviews").select("*").eq("opportunity_id", id).order("interview_date", { ascending: false }),
    supabase.from("mi_validation_experiments").select("*").eq("opportunity_id", id).order("created_at", { ascending: false }),
    supabase.from("mi_commercial_proposals").select("*").eq("opportunity_id", id).order("created_at", { ascending: false }),
    supabase.from("mi_paid_pilots").select("*").eq("opportunity_id", id).order("created_at", { ascending: false }),
  ]);
  const g = evaluateGates(
    settings.validation_gates,
    (interviews ?? []) as never,
    (proposals ?? []).map((p) => ({ ...p, deposit_gbp: p.deposit_gbp === null ? null : Number(p.deposit_gbp) })) as never,
    (pilots ?? []).map((p) => ({ ...p, fee_gbp: Number(p.fee_gbp), delivery_cost_gbp: p.delivery_cost_gbp === null ? null : Number(p.delivery_cost_gbp) })) as never,
  );
  const writer = canWrite(s.role);
  const questions = interviewQuestions({ targetCustomer: o.target_customer, customerProblem: o.customer_problem, currentWorkaround: o.current_workaround });
  const today = new Date().toISOString().slice(0, 10);
  return (
    <>
      <PageHeader
        title={`Validate: ${o.name}`}
        description={<span className="flex items-center gap-2"><StageBadge stage={o.validation_stage} /><Link className="text-xs text-accent" href={`/opportunities/${o.id}`}>Opportunity report →</Link></span>}
        actions={<GenerateReportButton type="commercial_validation" opportunityId={o.id} label="Validation report" />}
      />
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="flex min-w-0 flex-col gap-4">
          <Card>
            <CardHeader><CardTitle>Validation gates</CardTitle><Link href="/settings?tab=gates" className="text-xs text-accent">Configure</Link></CardHeader>
            <CardContent className="flex flex-col gap-2">
              {g.gates.map((x) => (
                <div key={x.key} className="flex items-start gap-2 text-sm">
                  {x.passed ? <CheckCircle2 className="mt-0.5 size-4 text-positive" /> : <XCircle className="mt-0.5 size-4 text-muted" />}
                  <div className="flex-1"><div className="font-medium">{x.label}</div><div className="text-xs text-muted">{x.detail}</div></div>
                  <span className="text-sm tabular">{x.actual ?? "?"} / {x.required}{x.key === "minDeliveryMarginPct" ? "%" : ""}</span>
                </div>
              ))}
              <Notice tone={g.allPassed ? "positive" : "info"} className="mt-1">{g.allPassed ? "All configured gates are met with customer evidence." : "Gates are starting hypotheses, not universal requirements. Prioritise evidence of past behaviour and payment."}</Notice>
            </CardContent>
          </Card>

          <Tabs defaultValue="interviews">
            <TabsList>
              <TabsTrigger value="interviews">Interviews ({interviews?.length ?? 0})</TabsTrigger>
              <TabsTrigger value="experiments">Experiments ({experiments?.length ?? 0})</TabsTrigger>
              <TabsTrigger value="proposals">Proposals ({proposals?.length ?? 0})</TabsTrigger>
              <TabsTrigger value="pilots">Paid pilots ({pilots?.length ?? 0})</TabsTrigger>
            </TabsList>
            <TabsContent value="interviews">
              <Card>
                <CardHeader>
                  <span className="text-xs text-muted">Contact details are personal data: stored securely, excluded from reports and never sent to AI providers{settings.privacy.sendCustomerDataToAi ? " (note: AI sharing is enabled in Settings)" : ""}.</span>
                  {writer ? <RecordDialog table="mi_customer_interviews" opportunityId={o.id} fields={INTERVIEW_FIELDS} title="Add interview" defaults={{ interview_date: today, is_relevant: true, willingness_to_pay: "unknown" }} /> : null}
                </CardHeader>
                <Table>
                  <THead><tr><TH>Date</TH><TH>Organisation</TH><TH>Problem</TH><TH>Spend</TH><TH>Budget / authority</TH><TH>WTP</TH><TH>Notes</TH><TH /></tr></THead>
                  <tbody>
                    {(interviews ?? []).map((i) => (
                      <TR key={i.id}>
                        <TD className="text-xs">{formatDate(i.interview_date)}{i.source === "outreach" ? <Badge tone="info" className="ml-1">Outreach</Badge> : null}</TD>
                        <TD><div className="font-medium">{i.organisation_name}</div><div className="text-xs text-muted">{[i.interviewee_name, i.interviewee_role].filter(Boolean).join(" · ")}{i.is_relevant ? "" : " · not relevant"}</div></TD>
                        <TD className="text-xs">{yn(i.problem_confirmed)}{i.problem_severity !== null ? ` · ${i.problem_severity}/10` : ""}</TD>
                        <TD className="text-xs tabular">{i.current_spend_gbp !== null ? formatGbp(i.current_spend_gbp) : "—"}</TD>
                        <TD className="text-xs">{yn(i.budget_available)} / {yn(i.has_buying_authority)}</TD>
                        <TD><Badge tone={i.willingness_to_pay === "committed" || i.willingness_to_pay === "strong_interest" ? "positive" : "neutral"}>{humanise(i.willingness_to_pay)}</Badge></TD>
                        <TD className="max-w-xs text-xs text-muted">{i.existing_solution ? `Uses: ${i.existing_solution}. ` : ""}{i.notes}</TD>
                        <TD className="whitespace-nowrap">{writer ? <><RecordDialog table="mi_customer_interviews" opportunityId={o.id} fields={INTERVIEW_FIELDS} title="Edit interview" initial={i} recordId={i.id} /><DeleteRecord table="mi_customer_interviews" opportunityId={o.id} recordId={i.id} /></> : null}</TD>
                      </TR>
                    ))}
                  </tbody>
                </Table>
              </Card>
            </TabsContent>
            <TabsContent value="experiments">
              <Card>
                <CardHeader><span className="text-xs text-muted">Build → measure → learn. Record each hypothesis, how you tested it and what you learned.</span>{writer ? <RecordDialog table="mi_validation_experiments" opportunityId={o.id} fields={EXPERIMENT_FIELDS} title="Add experiment" defaults={{ kind: "customer_discovery", status: "planned" }} /> : null}</CardHeader>
                <Table>
                  <THead><tr><TH>Hypothesis</TH><TH>Type</TH><TH>Metric</TH><TH>Status</TH><TH>Learning</TH><TH /></tr></THead>
                  <tbody>{(experiments ?? []).map((x) => (
                    <TR key={x.id}>
                      <TD className="max-w-sm text-sm">{x.hypothesis}</TD><TD className="text-xs">{humanise(x.kind)}</TD><TD className="text-xs">{x.success_metric}</TD>
                      <TD><Badge tone={x.status === "passed" ? "positive" : x.status === "failed" ? "negative" : "neutral"}>{x.status}</Badge></TD>
                      <TD className="max-w-xs text-xs text-muted">{x.learning ?? x.result}</TD>
                      <TD className="whitespace-nowrap">{writer ? <><RecordDialog table="mi_validation_experiments" opportunityId={o.id} fields={EXPERIMENT_FIELDS} title="Edit experiment" initial={x} recordId={x.id} /><DeleteRecord table="mi_validation_experiments" opportunityId={o.id} recordId={x.id} /></> : null}</TD>
                    </TR>
                  ))}</tbody>
                </Table>
              </Card>
            </TabsContent>
            <TabsContent value="proposals">
              <Card>
                <CardHeader><span className="text-xs text-muted">Proposals, letters of intent, deposits and reasons for rejection.</span>{writer ? <RecordDialog table="mi_commercial_proposals" opportunityId={o.id} fields={PROPOSAL_FIELDS} title="Add proposal" defaults={{ status: "draft" }} /> : null}</CardHeader>
                <Table>
                  <THead><tr><TH>Customer</TH><TH>Value</TH><TH>Status</TH><TH>LOI</TH><TH>Deposit</TH><TH>Rejection reason</TH><TH /></tr></THead>
                  <tbody>{(proposals ?? []).map((p) => (
                    <TR key={p.id}>
                      <TD>{p.customer_name}</TD><TD className="text-xs tabular">{p.build_value_gbp ? formatGbp(p.build_value_gbp) : "—"}{p.monthly_retainer_gbp ? ` + ${formatGbp(p.monthly_retainer_gbp)}/mo` : ""}</TD>
                      <TD><Badge tone={p.status === "accepted" ? "positive" : p.status === "rejected" ? "negative" : "neutral"}>{p.status}</Badge></TD>
                      <TD className="text-xs">{p.letter_of_intent ? "Yes" : "—"}</TD><TD className="text-xs tabular">{p.deposit_gbp ? formatGbp(p.deposit_gbp) : "—"}</TD><TD className="max-w-xs text-xs text-muted">{p.rejection_reason}</TD>
                      <TD className="whitespace-nowrap">{writer ? <><RecordDialog table="mi_commercial_proposals" opportunityId={o.id} fields={PROPOSAL_FIELDS} title="Edit proposal" initial={p} recordId={p.id} /><DeleteRecord table="mi_commercial_proposals" opportunityId={o.id} recordId={p.id} /></> : null}</TD>
                    </TR>
                  ))}</tbody>
                </Table>
              </Card>
            </TabsContent>
            <TabsContent value="pilots">
              <Card>
                <CardHeader><span className="text-xs text-muted">Paid pilots and implementations, with delivery cost to evidence margins.</span>{writer ? <RecordDialog table="mi_paid_pilots" opportunityId={o.id} fields={PILOT_FIELDS} title="Add paid pilot" defaults={{ status: "planned", outcome: "pending" }} /> : null}</CardHeader>
                <Table>
                  <THead><tr><TH>Customer</TH><TH>Fee</TH><TH>Delivery cost</TH><TH>Margin</TH><TH>Status</TH><TH>Outcome</TH><TH /></tr></THead>
                  <tbody>{(pilots ?? []).map((p) => {
                    const margin = p.delivery_cost_gbp !== null && Number(p.fee_gbp) > 0 ? ((Number(p.fee_gbp) - Number(p.delivery_cost_gbp)) / Number(p.fee_gbp)) * 100 : null;
                    return (
                      <TR key={p.id}>
                        <TD>{p.customer_name}</TD><TD className="text-xs tabular">{formatGbp(p.fee_gbp)}</TD><TD className="text-xs tabular">{p.delivery_cost_gbp !== null ? formatGbp(p.delivery_cost_gbp) : "—"}</TD>
                        <TD className="text-xs tabular">{margin === null ? "—" : `${margin.toFixed(0)}%`}</TD><TD><Badge tone="neutral">{p.status}</Badge></TD>
                        <TD><Badge tone={p.outcome === "successful" ? "positive" : p.outcome === "unsuccessful" ? "negative" : "neutral"}>{p.outcome}</Badge></TD>
                        <TD className="whitespace-nowrap">{writer ? <><RecordDialog table="mi_paid_pilots" opportunityId={o.id} fields={PILOT_FIELDS} title="Edit pilot" initial={{ ...p, fee_gbp: Number(p.fee_gbp) }} recordId={p.id} /><DeleteRecord table="mi_paid_pilots" opportunityId={o.id} recordId={p.id} /></> : null}</TD>
                      </TR>
                    );
                  })}</tbody>
                </Table>
              </Card>
            </TabsContent>
          </Tabs>
        </div>
        <div className="flex flex-col gap-4">
          {writer ? <Card><CardHeader><CardTitle>Move stage</CardTitle></CardHeader><CardContent><StageControl opportunityId={o.id} stage={o.validation_stage} /></CardContent></Card> : null}
          <Card>
            <CardHeader><div><CardTitle>Customer interview guide</CardTitle><p className="text-xs text-muted">Customer Development: past behaviour, current spending, existing problems — not hypothetical interest.</p></div></CardHeader>
            <CardContent className="flex flex-col gap-3">
              {questions.map((sec) => (
                <div key={sec.section}>
                  <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">{sec.section}</div>
                  <ol className="list-decimal space-y-1 pl-4 text-sm">{sec.questions.map((q, i) => <li key={i}>{q}</li>)}</ol>
                </div>
              ))}
              <p className="text-[11px] text-muted">Avoid: “Would you use…?”, “Would you pay for…?”, pitching before listening.</p>
            </CardContent>
          </Card>
        </div>
      </div>
    </>
  );
}
