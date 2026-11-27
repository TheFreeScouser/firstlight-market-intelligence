"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Plus, Sparkles, Trash2 } from "lucide-react";
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Field, Input, NativeSelect, Notice, Stat, Textarea } from "@/components/ui/primitives";
import { Switch } from "@/components/ui/interactive";
import { useServerAction } from "@/components/common/use-action";
import { blueprintEconomics } from "@/lib/domain/product";
import { formatGbp } from "@/lib/utils";
import { requestProductisationReview, saveBlueprintVersion, type BlueprintInputT } from "../actions";

interface Review {
  summary: string;
  standardise: string[];
  delegate: string[];
  automate: string[];
  keep_custom: string[];
  suggested_components: { name: string; kind: "standard" | "custom"; hours: number; notes: string }[];
  pricing_observations: string[];
  risks: string[];
  data_protection_notes: string[];
  reviewed_at?: string;
}

const lines = (v: string) => v.split("\n").map((x) => x.trim()).filter(Boolean);

export function BlueprintEditor({ id, initial, review, canWrite, reviewJob }: { id: string; initial: BlueprintInputT; review: Review | null; canWrite: boolean; reviewJob: { id: string; status: string } | null }) {
  const router = useRouter();
  const [v, setV] = useState<BlueprintInputT>(initial);
  const [note, setNote] = useState("");
  const { pending, run } = useServerAction();
  const set = <K extends keyof BlueprintInputT>(k: K, val: BlueprintInputT[K]) => setV((s) => ({ ...s, [k]: val }));
  const num = (k: keyof BlueprintInputT) => (e: React.ChangeEvent<HTMLInputElement>) => set(k, Number(e.target.value || 0) as never);
  const e = useMemo(
    () =>
      blueprintEconomics({
        components: v.components, buildPrice: v.build_price_gbp, monthlyRetainer: v.monthly_retainer_gbp, operatingCostMonthly: v.operating_cost_monthly_gbp,
        supportHoursMonthly: v.support_hours_monthly, founderSharePct: v.founder_share_pct, contractorRate: v.contractor_rate_gbp,
        developmentCost: v.development_cost_gbp, founderWeeklyCapacityHours: v.founder_weekly_capacity_hours,
      }),
    [v],
  );
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Reusable components" value={e.reusablePctByHours === null ? "—" : `${e.reusablePctByHours}%`} sub={`by hours · ${e.reusablePctByCount ?? "—"}% by count`} tone={e.reusablePctByHours !== null && e.reusablePctByHours >= 75 ? "positive" : "warning"} />
        <Stat label="Implementation" value={`${e.totalHours}h`} sub={e.estimatedDeliveryWeeks !== null ? `~${e.estimatedDeliveryWeeks} weeks delivery` : "—"} />
        <Stat label="Build gross margin" value={e.buildGrossMarginPct === null ? "—" : `${e.buildGrossMarginPct}%`} sub={`Retainer margin ${e.retainerGrossMarginPct ?? "—"}%`} />
        <Stat label="£ per founder hour (yr 1)" value={e.contributionPerFounderHour === null ? "—" : formatGbp(e.contributionPerFounderHour)} sub={`${e.firstYearFounderHoursPerCustomer}h per customer`} />
        <Stat label="Break-even customers" value={e.breakEvenCustomers ?? "Never"} sub={`Development cost ${formatGbp(v.development_cost_gbp)}`} />
        <Stat label="First-year gross profit / customer" value={formatGbp(e.firstYearGrossProfitPerCustomer)} sub={`Revenue ${formatGbp(e.firstYearRevenuePerCustomer)}`} />
        <Stat label="Recurring revenue / customer" value={`${formatGbp(e.annualRecurringRevenuePerCustomer)}/yr`} />
        <Stat label="Operating cost" value={`${formatGbp(v.operating_cost_monthly_gbp)}/mo`} sub="per customer" />
      </div>
      {e.warnings.length ? <Notice tone="warning"><ul className="list-disc pl-4">{e.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul></Notice> : null}
      <p className="text-[11px] text-muted">All figures are estimates calculated from the inputs below.</p>

      <Card>
        <CardHeader><CardTitle>Product definition</CardTitle></CardHeader>
        <CardContent className="grid gap-3 md:grid-cols-2">
          <Field label="Product name"><Input value={v.name} onChange={(x) => set("name", x.target.value)} /></Field>
          <Field label="Target customer"><Input value={v.target_customer} onChange={(x) => set("target_customer", x.target.value)} /></Field>
          <Field label="Problem being solved" className="md:col-span-2"><Textarea value={v.problem} onChange={(x) => set("problem", x.target.value)} /></Field>
          <Field label="Value proposition" className="md:col-span-2"><Textarea value={v.value_proposition} onChange={(x) => set("value_proposition", x.target.value)} /></Field>
          <Field label="Standard scope" className="md:col-span-2"><Textarea value={v.standard_scope} onChange={(x) => set("standard_scope", x.target.value)} /></Field>
          <Field label="Deliverables (one per line)"><Textarea value={v.deliverables.join("\n")} onChange={(x) => set("deliverables", lines(x.target.value))} /></Field>
          <Field label="Required technology (one per line)"><Textarea value={v.technology.join("\n")} onChange={(x) => set("technology", lines(x.target.value))} /></Field>
          <Field label="Integrations (one per line)"><Textarea value={v.integrations.join("\n")} onChange={(x) => set("integrations", lines(x.target.value))} /></Field>
          <Field label="Deployment process"><Textarea value={v.deployment_process} onChange={(x) => set("deployment_process", x.target.value)} /></Field>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Components</CardTitle><span className="text-xs text-muted">Standard = reusable across customers · Custom = built per customer</span></CardHeader>
        <CardContent className="flex flex-col gap-2">
          {v.components.map((c, i) => (
            <div key={i} className="grid grid-cols-[minmax(0,1fr)_120px_90px_32px] items-center gap-2">
              <Input value={c.name} onChange={(x) => set("components", v.components.map((y, j) => (j === i ? { ...y, name: x.target.value } : y)))} aria-label="Component name" />
              <NativeSelect value={c.kind} onChange={(x) => set("components", v.components.map((y, j) => (j === i ? { ...y, kind: x.target.value as "standard" | "custom" } : y)))} aria-label="Component type">
                <option value="standard">Standard</option>
                <option value="custom">Custom</option>
              </NativeSelect>
              <Input type="number" min={0} step={0.5} value={c.hours} onChange={(x) => set("components", v.components.map((y, j) => (j === i ? { ...y, hours: Number(x.target.value || 0) } : y)))} aria-label="Hours" />
              <Button size="icon" variant="ghost" onClick={() => set("components", v.components.filter((_, j) => j !== i))} aria-label="Remove component"><Trash2 /></Button>
            </div>
          ))}
          <Button variant="outline" size="sm" className="self-start" onClick={() => set("components", [...v.components, { name: "New component", kind: "standard", hours: 2 }])}><Plus />Add component</Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Commercials & operations</CardTitle></CardHeader>
        <CardContent className="grid gap-3 md:grid-cols-4">
          <Field label="Build price (£)"><Input type="number" min={0} value={v.build_price_gbp} onChange={num("build_price_gbp")} /></Field>
          <Field label="Monthly retainer (£)"><Input type="number" min={0} value={v.monthly_retainer_gbp} onChange={num("monthly_retainer_gbp")} /></Field>
          <Field label="Operating cost / month (£)"><Input type="number" min={0} value={v.operating_cost_monthly_gbp} onChange={num("operating_cost_monthly_gbp")} /></Field>
          <Field label="Productisation investment (£)" hint="One-off cost to build the reusable product"><Input type="number" min={0} value={v.development_cost_gbp} onChange={num("development_cost_gbp")} /></Field>
          <Field label="Support hours / month"><Input type="number" min={0} value={v.support_hours_monthly} onChange={num("support_hours_monthly")} /></Field>
          <Field label="Founder share of delivery (%)"><Input type="number" min={0} max={100} value={v.founder_share_pct} onChange={num("founder_share_pct")} /></Field>
          <Field label="Contractor rate (£/h)"><Input type="number" min={0} value={v.contractor_rate_gbp} onChange={num("contractor_rate_gbp")} /></Field>
          <Field label="Founder capacity (h/week)"><Input type="number" min={1} value={v.founder_weekly_capacity_hours} onChange={num("founder_weekly_capacity_hours")} /></Field>
          <Field label="Expected customer ROI" className="md:col-span-2"><Textarea value={v.expected_customer_roi} onChange={(x) => set("expected_customer_roi", x.target.value)} /></Field>
          <Field label="Support requirements" className="md:col-span-2"><Textarea value={v.support_requirements} onChange={(x) => set("support_requirements", x.target.value)} /></Field>
          <Field label="Data protection requirements (UK GDPR / PECR)" className="md:col-span-2"><Textarea value={v.data_protection} onChange={(x) => set("data_protection", x.target.value)} /></Field>
          <Field label="Known limitations (one per line)" className="md:col-span-2"><Textarea value={v.limitations.join("\n")} onChange={(x) => set("limitations", lines(x.target.value))} /></Field>
          <Field label="Status"><NativeSelect value={v.status} onChange={(x) => set("status", x.target.value as BlueprintInputT["status"])}><option value="draft">Draft</option><option value="active">Active</option><option value="archived">Archived</option></NativeSelect></Field>
          <label className="flex items-center gap-2 self-end text-sm"><Switch checked={v.is_template} onCheckedChange={(c) => set("is_template", c)} />Reusable template</label>
        </CardContent>
      </Card>

      {canWrite ? (
        <Card>
          <CardContent className="flex flex-wrap items-end gap-3">
            <Field label="Change note (required)" className="min-w-72 flex-1"><Input value={note} onChange={(x) => setNote(x.target.value)} placeholder="e.g. Standardised onboarding; raised retainer" /></Field>
            <Button variant="accent" disabled={pending} onClick={() => run(() => saveBlueprintVersion(id, v, note), "New version saved", (r) => { if (r.ok && r.data) router.push(`/products/${r.data}`); })}>Save as new version</Button>
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <div><CardTitle className="flex items-center gap-1.5"><Sparkles className="size-4 text-accent" />AI productisation review</CardTitle><p className="text-xs text-muted">Identifies what to standardise, delegate or automate. Uses only the blueprint — no customer data.</p></div>
          {canWrite ? (
            reviewJob ? <Link href={`/jobs/${reviewJob.id}`} className="text-xs text-accent">Review {reviewJob.status.replace("_", " ")} →</Link> :
            <Button variant="outline" disabled={pending} onClick={() => run(() => requestProductisationReview(id), "Review queued")}>Run review</Button>
          ) : null}
        </CardHeader>
        <CardContent className="text-sm">
          {review ? (
            <div className="flex flex-col gap-3">
              <p>{review.summary} <Badge tone="warning">AI inference</Badge></p>
              <div className="grid gap-3 md:grid-cols-2">
                {([["Standardise", review.standardise], ["Automate", review.automate], ["Delegate", review.delegate], ["Keep custom", review.keep_custom]] as const).map(([t, items]) => (
                  <div key={t}><div className="mb-1 text-xs font-semibold uppercase text-muted">{t}</div><ul className="list-disc pl-4 text-xs">{items.map((x, i) => <li key={i}>{x}</li>)}</ul></div>
                ))}
              </div>
              {review.suggested_components.length ? (
                <div>
                  <div className="mb-1 text-xs font-semibold uppercase text-muted">Suggested components</div>
                  <ul className="text-xs">{review.suggested_components.map((c, i) => <li key={i}>{c.name} — {c.kind}, {c.hours}h {c.notes ? `(${c.notes})` : ""}</li>)}</ul>
                  {canWrite ? <Button size="sm" variant="ghost" className="text-accent" onClick={() => set("components", review.suggested_components.map(({ name, kind, hours }) => ({ name, kind, hours })))}>Use suggested components</Button> : null}
                </div>
              ) : null}
              {review.data_protection_notes.length ? <div className="text-xs"><span className="font-medium">Data protection:</span> {review.data_protection_notes.join("; ")}</div> : null}
              {review.risks.length ? <div className="text-xs"><span className="font-medium">Risks:</span> {review.risks.join("; ")}</div> : null}
            </div>
          ) : <p className="text-muted">No review yet.</p>}
        </CardContent>
      </Card>
    </div>
  );
}
