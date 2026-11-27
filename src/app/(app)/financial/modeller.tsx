"use client";

import { useMemo, useState } from "react";
import { Trash2 } from "lucide-react";
import { Button, Card, CardContent, CardHeader, CardTitle, Field, Input, Notice, Stat, Table, TD, TH, THead, TR } from "@/components/ui/primitives";
import { CashflowChart, CompareBars } from "@/components/charts/charts";
import { useServerAction } from "@/components/common/use-action";
import { compareModels, runScenarios, validateInputs, type CommercialModel, type FinancialInputs, type FinancialResults } from "@/lib/domain/financial";
import { formatDate, formatGbp, formatNumber } from "@/lib/utils";
import { deleteScenario, saveScenario } from "./actions";

type Def = { key: keyof FinancialInputs; label: string; step?: number; pct?: boolean; group: string };
const FIELDS: Def[] = [
  { key: "clientsPerYear", label: "New clients per year", group: "Volume" },
  { key: "salesConversionRate", label: "Sales conversion (audit → build)", pct: true, group: "Volume" },
  { key: "auditPrice", label: "Audit price (£)", step: 50, group: "Pricing" },
  { key: "averageBuildPrice", label: "Average build price (£)", step: 100, group: "Pricing" },
  { key: "monthlyRetainer", label: "Monthly retainer (£)", step: 25, group: "Pricing" },
  { key: "retainerConversionRate", label: "Retainer conversion", pct: true, group: "Recurring" },
  { key: "monthlyChurn", label: "Monthly churn", pct: true, group: "Recurring" },
  { key: "customerAcquisitionCost", label: "Acquisition cost per client (£)", step: 50, group: "Costs" },
  { key: "deliveryHoursPerClient", label: "Delivery hours per build", group: "Delivery" },
  { key: "auditHours", label: "Hours per audit", group: "Delivery" },
  { key: "salesHoursPerClient", label: "Founder sales hours per client", group: "Delivery" },
  { key: "supportHoursPerClientMonthly", label: "Support hours / client / month", step: 0.5, group: "Delivery" },
  { key: "founderDeliveryShare", label: "Founder share of delivery", pct: true, group: "Delivery" },
  { key: "contractorHourlyRate", label: "Contractor cost (£/h)", group: "Costs" },
  { key: "founderHourlyOpportunityCost", label: "Founder opportunity cost (£/h)", group: "Costs" },
  { key: "softwareCostsMonthly", label: "Software costs (£/month)", group: "Costs" },
  { key: "aiApiCostPerClientMonthly", label: "AI API cost (£/client/month)", group: "Costs" },
  { key: "hostingCostPerClientMonthly", label: "Hosting (£/client/month)", group: "Costs" },
  { key: "initialInvestment", label: "Initial investment (£)", step: 500, group: "Costs" },
];

function Metrics({ r }: { r: FinancialResults }) {
  const y = r.year1;
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
      <Stat label="Annual revenue" value={formatGbp(y.revenue)} sub={`${formatGbp(y.monthlyRevenueAverage)}/month average`} />
      <Stat label="Gross profit" value={formatGbp(y.grossProfit)} sub={`Gross margin ${y.grossMarginPct ?? "—"}%`} />
      <Stat label="Operating profit (pre-tax)" value={formatGbp(y.operatingProfit)} tone={y.operatingProfit < 0 ? "negative" : undefined} sub={`Margin ${y.operatingMarginPct ?? "—"}%`} />
      <Stat label="Profit per founder hour" value={y.profitPerFounderHour === null ? "—" : formatGbp(y.profitPerFounderHour)} sub={`${formatNumber(y.founderHours)} founder hours/yr`} />
      <Stat label="Recurring revenue collected (yr 1)" value={formatGbp(y.collectedRecurringRevenue)} sub="Cash invoiced in-year" />
      <Stat label="Year-end MRR" value={formatGbp(y.yearEndMrr)} sub={`${formatNumber(y.yearEndRetainedClients, 1)} retained clients`} />
      <Stat label="Year-end ARR (annualised)" value={formatGbp(y.yearEndArr)} sub="Run-rate, not revenue received" />
      <Stat label="Economic profit" value={formatGbp(y.economicProfit)} sub="After valuing founder time" tone={y.economicProfit < 0 ? "warning" : undefined} />
      <Stat label="Customer lifetime value" value={formatGbp(r.unitEconomics.customerLifetimeValue)} sub={`Retainer life ${r.unitEconomics.expectedRetainerLifetimeMonths ?? "—"} months`} />
      <Stat label="CAC / LTV:CAC" value={`${formatGbp(r.unitEconomics.customerAcquisitionCost)} · ${r.unitEconomics.ltvToCac ?? "—"}×`} sub={`CAC payback ${r.unitEconomics.cacPaybackMonths ?? "—"} months`} />
      <Stat label="Break-even" value={r.breakEvenMonth ? `Month ${r.breakEvenMonth}` : "Not within 36 months"} sub={`Needs ${r.breakEvenClientsPerYear ?? "—"} clients/yr to cover fixed costs`} />
      <Stat label="Payback period" value={r.paybackPeriodMonths === null ? "Not within 36 months" : `${r.paybackPeriodMonths} months`} sub="Initial investment recovered" />
    </div>
  );
}

export function FinancialModeller({ base, current, target, saved, canWrite }: { base: FinancialInputs; current: CommercialModel; target: CommercialModel; saved: { id: string; name: string; inputs: FinancialInputs; notes: string | null; created_at: string }[]; canWrite: boolean }) {
  const [inputs, setInputs] = useState<FinancialInputs>(base);
  const [targetClients, setTargetClients] = useState(target.clientsPerYear);
  const [name, setName] = useState("");
  const [notes, setNotes] = useState("");
  const { pending, run } = useServerAction();
  const errors = validateInputs(inputs);
  const scenarios = useMemo(() => (errors.length ? null : runScenarios(inputs)), [inputs, errors.length]);
  const comparison = useMemo(() => (errors.length ? null : compareModels(inputs, current, { ...target, clientsPerYear: targetClients })), [inputs, current, target, targetClients, errors.length]);
  const groups = [...new Set(FIELDS.map((f) => f.group))];

  return (
    <div className="grid gap-4 xl:grid-cols-[340px_minmax(0,1fr)]">
      <Card className="self-start">
        <CardHeader><CardTitle>Inputs</CardTitle><Button size="sm" variant="ghost" onClick={() => setInputs(base)}>Reset</Button></CardHeader>
        <CardContent className="flex flex-col gap-4">
          {groups.map((g) => (
            <div key={g}>
              <div className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-muted">{g}</div>
              <div className="grid grid-cols-2 gap-2">
                {FIELDS.filter((f) => f.group === g).map((f) => (
                  <Field key={f.key} label={f.label}>
                    <Input
                      type="number"
                      min={0}
                      max={f.pct ? 100 : undefined}
                      step={f.pct ? 1 : f.step ?? 1}
                      value={f.pct ? Math.round(inputs[f.key] * 1000) / 10 : inputs[f.key]}
                      onChange={(e) => setInputs((s) => ({ ...s, [f.key]: f.pct ? Number(e.target.value || 0) / 100 : Number(e.target.value || 0) }))}
                    />
                  </Field>
                ))}
              </div>
            </div>
          ))}
          {canWrite ? (
            <div className="flex flex-col gap-2 border-t border-border pt-3">
              <Field label="Save as scenario"><Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Productised accountancy offer" /></Field>
              <Input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Notes (assumptions, sources)" />
              <Button variant="outline" disabled={pending || name.trim().length < 2 || errors.length > 0} onClick={() => run(() => saveScenario(name, inputs, notes), "Scenario saved", (r) => r.ok && setName(""))}>Save scenario</Button>
            </div>
          ) : null}
        </CardContent>
      </Card>
      <div className="flex min-w-0 flex-col gap-4">
        {errors.length ? <Notice tone="negative">{errors.join(" · ")}</Notice> : null}
        {scenarios ? (
          <>
            <Metrics r={scenarios.expected} />
            {scenarios.expected.warnings.length ? <Notice tone="warning">{scenarios.expected.warnings.join(" ")}</Notice> : null}
            <Card>
              <CardHeader><CardTitle>Scenarios</CardTitle><span className="text-xs text-muted">Conservative and optimistic adjust volume, conversion, churn, delivery hours and CAC</span></CardHeader>
              <Table>
                <THead><tr><TH>Year 1</TH><TH className="text-right">Conservative</TH><TH className="text-right">Expected</TH><TH className="text-right">Optimistic</TH></tr></THead>
                <tbody>
                  {([
                    ["Revenue", (r: FinancialResults) => formatGbp(r.year1.revenue)],
                    ["Gross profit", (r: FinancialResults) => formatGbp(r.year1.grossProfit)],
                    ["Operating profit (pre-tax)", (r: FinancialResults) => formatGbp(r.year1.operatingProfit)],
                    ["Recurring revenue collected in-year", (r: FinancialResults) => formatGbp(r.year1.collectedRecurringRevenue)],
                    ["Year-end ARR (annualised)", (r: FinancialResults) => formatGbp(r.year1.yearEndArr)],
                    ["Founder hours", (r: FinancialResults) => formatNumber(r.year1.founderHours)],
                    ["Profit per founder hour", (r: FinancialResults) => (r.year1.profitPerFounderHour === null ? "—" : formatGbp(r.year1.profitPerFounderHour))],
                    ["LTV:CAC", (r: FinancialResults) => `${r.unitEconomics.ltvToCac ?? "—"}×`],
                    ["Break-even month", (r: FinancialResults) => (r.breakEvenMonth ? String(r.breakEvenMonth) : ">36")],
                  ] as const).map(([label, f]) => (
                    <TR key={label}><TD>{label}</TD><TD className="text-right tabular">{f(scenarios.conservative)}</TD><TD className="text-right tabular font-medium">{f(scenarios.expected)}</TD><TD className="text-right tabular">{f(scenarios.optimistic)}</TD></TR>
                  ))}
                </tbody>
              </Table>
              <CardContent>
                <CashflowChart data={scenarios.expected.months.map((m, i) => ({ month: m.month, conservative: scenarios.conservative.months[i].cumulativeCash, expected: m.cumulativeCash, optimistic: scenarios.optimistic.months[i].cumulativeCash }))} />
                <p className="text-center text-[11px] text-muted">Cumulative operating cash after initial investment (36 months)</p>
              </CardContent>
            </Card>
          </>
        ) : null}
        {comparison ? (
          <Card>
            <CardHeader>
              <div><CardTitle>Current model vs target productised model</CardTitle><p className="text-xs text-muted">Same delivery and cost assumptions; only prices and volumes differ. Configure models in Settings → Commercial model.</p></div>
              <Field label="Target clients / year" className="w-40"><Input type="number" min={0} value={targetClients} onChange={(e) => setTargetClients(Number(e.target.value || 0))} /></Field>
            </CardHeader>
            <CardContent className="grid gap-4 lg:grid-cols-2">
              <Table>
                <THead><tr><TH /><TH className="text-right">Current</TH><TH className="text-right">Target</TH><TH className="text-right">Change</TH></tr></THead>
                <tbody>
                  <TR><TD>Build price</TD><TD className="text-right tabular">{formatGbp(current.averageBuildPrice)}</TD><TD className="text-right tabular">{formatGbp(target.averageBuildPrice)}</TD><TD /></TR>
                  <TR><TD>Monthly support</TD><TD className="text-right tabular">{formatGbp(current.monthlyRetainer)}</TD><TD className="text-right tabular">{formatGbp(target.monthlyRetainer)}</TD><TD /></TR>
                  <TR><TD>Clients / year</TD><TD className="text-right tabular">{current.clientsPerYear}</TD><TD className="text-right tabular">{targetClients}</TD><TD /></TR>
                  <TR><TD>Revenue (yr 1)</TD><TD className="text-right tabular">{formatGbp(comparison.current.result.year1.revenue)}</TD><TD className="text-right tabular">{formatGbp(comparison.target.result.year1.revenue)}</TD><TD className="text-right tabular text-positive">{formatGbp(comparison.delta.revenue)}</TD></TR>
                  <TR><TD>Operating profit (yr 1)</TD><TD className="text-right tabular">{formatGbp(comparison.current.result.year1.operatingProfit)}</TD><TD className="text-right tabular">{formatGbp(comparison.target.result.year1.operatingProfit)}</TD><TD className="text-right tabular">{formatGbp(comparison.delta.operatingProfit)}</TD></TR>
                  <TR><TD>Recurring collected in-year</TD><TD className="text-right tabular">{formatGbp(comparison.current.result.year1.collectedRecurringRevenue)}</TD><TD className="text-right tabular">{formatGbp(comparison.target.result.year1.collectedRecurringRevenue)}</TD><TD /></TR>
                  <TR><TD>Year-end ARR</TD><TD className="text-right tabular">{formatGbp(comparison.current.result.year1.yearEndArr)}</TD><TD className="text-right tabular">{formatGbp(comparison.target.result.year1.yearEndArr)}</TD><TD className="text-right tabular">{formatGbp(comparison.delta.yearEndArr)}</TD></TR>
                  <TR><TD>Profit / founder hour</TD><TD className="text-right tabular">{formatGbp(comparison.current.result.year1.profitPerFounderHour)}</TD><TD className="text-right tabular">{formatGbp(comparison.target.result.year1.profitPerFounderHour)}</TD><TD className="text-right tabular">{comparison.delta.profitPerFounderHour === null ? "—" : formatGbp(comparison.delta.profitPerFounderHour)}</TD></TR>
                </tbody>
              </Table>
              <CompareBars data={[
                { metric: "Revenue", current: comparison.current.result.year1.revenue, target: comparison.target.result.year1.revenue },
                { metric: "Operating profit", current: comparison.current.result.year1.operatingProfit, target: comparison.target.result.year1.operatingProfit },
                { metric: "Year-end ARR", current: comparison.current.result.year1.yearEndArr, target: comparison.target.result.year1.yearEndArr },
              ]} />
            </CardContent>
          </Card>
        ) : null}
        {saved.length ? (
          <Card>
            <CardHeader><CardTitle>Saved scenarios</CardTitle></CardHeader>
            <Table>
              <THead><tr><TH>Name</TH><TH>Notes</TH><TH>Saved</TH><TH /></tr></THead>
              <tbody>{saved.map((x) => (
                <TR key={x.id}>
                  <TD><button className="font-medium text-accent hover:underline cursor-pointer" onClick={() => setInputs({ ...base, ...x.inputs })}>{x.name}</button></TD>
                  <TD className="text-xs text-muted">{x.notes}</TD><TD className="text-xs">{formatDate(x.created_at)}</TD>
                  <TD>{canWrite ? <Button size="icon" variant="ghost" aria-label="Delete" onClick={() => run(() => deleteScenario(x.id), "Deleted")}><Trash2 /></Button> : null}</TD>
                </TR>
              ))}</tbody>
            </Table>
          </Card>
        ) : null}
      </div>
    </div>
  );
}
