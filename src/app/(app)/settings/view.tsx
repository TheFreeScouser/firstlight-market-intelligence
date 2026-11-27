"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Copy, Plus, XCircle } from "lucide-react";
import { toast } from "sonner";
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Field, Input, NativeSelect, Notice, Stat, Table, TD, TH, THead, TR, Textarea } from "@/components/ui/primitives";
import { Switch, Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/interactive";
import { SpendChart } from "@/components/charts/charts";
import { useServerAction } from "@/components/common/use-action";
import { JobStatusBadge } from "@/components/common/job-status";
import { MODEL_DEFAULTS, type OrgSettings } from "@/lib/settings";
import { totalWeight } from "@/lib/domain/scoring";
import type { ModelPrice } from "@/lib/domain/cost";
import { formatDate, formatGbp, formatNumber, relativeTime } from "@/lib/utils";
import {
  createDemoWorkspace, createIntegrationToken, testAiConnection, inviteMember, removeMember, revokeIntegrationToken, saveCriteria, updateMemberRole, updateSettings,
} from "./actions";

type Criterion = { id?: string; key: string; label: string; description: string; weight: number; active: boolean; sort_order: number };

interface Props {
  initialTab: string;
  isAdmin: boolean;
  isOwner: boolean;
  currentUserId: string;
  settings: OrgSettings;
  providers: { id: string; label: string; configured: boolean; envVar: string }[];
  searchProviders: { id: string; label: string; configured: boolean; envVar: string }[];
  adapters: { id: string; label: string; requiresKey: boolean; status: string; notes: string; envVar?: string }[];
  defaultPrices: Record<string, ModelPrice>;
  criteria: Criterion[];
  spend: { today: number; month: number };
  spendByDay: { day: string; gbp: number }[];
  usageByModel: { key: string; calls: number; tokensIn: number; tokensOut: number; gbp: number; cached: number }[];
  jobs: { id: string; objective: string; status: string; estimated_cost_gbp: number | null; actual_cost_gbp: number; created_at: string }[];
  members: { user_id: string; email: string; display_name: string | null; role: string; joined_at: string; last_sign_in_at: string | null }[];
  tokens: { id: string; name: string; created_at: string; last_used_at: string | null; revoked_at: string | null }[];
  emailReady: boolean;
  isDemo: boolean;
  appUrl: string;
}

function Status({ ok, label }: { ok: boolean; label?: string }) {
  return ok ? <Badge tone="positive"><CheckCircle2 className="size-3" />{label ?? "Configured"}</Badge> : <Badge tone="neutral"><XCircle className="size-3" />{label ?? "Not configured"}</Badge>;
}

export function SettingsView(p: Props) {
  const router = useRouter();
  const { pending, run } = useServerAction();
  const [ai, setAi] = useState(p.settings.ai);
  const [search, setSearch] = useState(p.settings.search);
  const [budgets, setBudgets] = useState(p.settings.budgets);
  const [scoring, setScoring] = useState(p.settings.scoring);
  const [gates, setGates] = useState(p.settings.validation_gates);
  const [commercial, setCommercial] = useState(p.settings.commercial);
  const [email, setEmail] = useState(p.settings.email);
  const [privacy, setPrivacy] = useState(p.settings.privacy);
  const [criteria, setCriteria] = useState<Criterion[]>(p.criteria);
  const [invite, setInvite] = useState({ email: "", role: "analyst" as "admin" | "analyst" | "viewer" });
  const [tokenName, setTokenName] = useState("FirstLight Outreach");
  const [newToken, setNewToken] = useState<string | null>(null);
  const [testResults, setTestResults] = useState<{ tier: string; model: string; ok: boolean; detail: string }[] | null>(null);
  const [priceRows, setPriceRows] = useState(Object.entries(p.settings.ai.priceOverrides).map(([model, v]) => ({ model, ...v })));
  const dis = !p.isAdmin || pending;
  const save = (section: Parameters<typeof updateSettings>[0], value: unknown) => run(() => updateSettings(section, value), "Settings saved");
  const num = (v: string) => (v === "" ? 0 : Number(v));
  const models = MODEL_DEFAULTS[ai.provider];
  const weightSum = totalWeight(criteria);

  return (
    <Tabs defaultValue={p.initialTab}>
      <TabsList>
        <TabsTrigger value="ai">AI & research</TabsTrigger>
        <TabsTrigger value="budgets">Budgets & usage</TabsTrigger>
        <TabsTrigger value="scoring">Scoring</TabsTrigger>
        <TabsTrigger value="gates">Validation gates</TabsTrigger>
        <TabsTrigger value="commercial">Commercial model</TabsTrigger>
        <TabsTrigger value="team">Team & access</TabsTrigger>
        <TabsTrigger value="integrations">Integrations</TabsTrigger>
        <TabsTrigger value="privacy">Privacy & alerts</TabsTrigger>
      </TabsList>

      <TabsContent value="ai" className="grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>AI provider</CardTitle></CardHeader>
          <CardContent className="flex flex-col gap-3">
            <Table>
              <THead><tr><TH>Provider</TH><TH>Server key</TH><TH>Status</TH></tr></THead>
              <tbody>{p.providers.map((x) => <TR key={x.id}><TD>{x.label}</TD><TD className="font-mono text-xs">{x.envVar}</TD><TD><Status ok={x.configured} /></TD></TR>)}</tbody>
            </Table>
            <p className="text-xs text-muted">Keys are set as server environment variables (never stored in the database or sent to the browser). Add the key in your hosting provider&apos;s environment settings and redeploy.</p>
            <div className="grid gap-3 md:grid-cols-2">
              <Field label="Active provider">
                <NativeSelect disabled={dis} value={ai.provider} onChange={(e) => setAi({ ...ai, provider: e.target.value as typeof ai.provider, extractionModel: undefined, synthesisModel: undefined })}>
                  {p.providers.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
                </NativeSelect>
              </Field>
              <Field label="Synthesis effort"><NativeSelect disabled={dis} value={ai.synthesisEffort} onChange={(e) => setAi({ ...ai, synthesisEffort: e.target.value as typeof ai.synthesisEffort })}><option value="low">Low (cheaper)</option><option value="medium">Medium</option><option value="high">High (deeper reasoning)</option></NativeSelect></Field>
              <Field label="Extraction & classification model" hint={`Lower-cost model. Default: ${models.extraction}`}><Input disabled={dis} value={ai.extractionModel ?? ""} placeholder={models.extraction} onChange={(e) => setAi({ ...ai, extractionModel: e.target.value || undefined })} /></Field>
              <Field label="Strategic synthesis model" hint={`More capable model. Default: ${models.synthesis}`}><Input disabled={dis} value={ai.synthesisModel ?? ""} placeholder={models.synthesis} onChange={(e) => setAi({ ...ai, synthesisModel: e.target.value || undefined })} /></Field>
            </div>
            <div>
              <div className="mb-1 text-xs font-medium text-muted">Price overrides (USD per 1M tokens) — unknown models are costed conservatively at $10/$50 until set</div>
              {priceRows.map((r, i) => (
                <div key={i} className="mb-1 grid grid-cols-[1fr_90px_90px_32px] gap-2">
                  <Input disabled={dis} value={r.model} onChange={(e) => setPriceRows(priceRows.map((x, j) => (j === i ? { ...x, model: e.target.value } : x)))} placeholder="model id" />
                  <Input disabled={dis} type="number" min={0} step={0.01} value={r.input} onChange={(e) => setPriceRows(priceRows.map((x, j) => (j === i ? { ...x, input: num(e.target.value) } : x)))} aria-label="Input price" />
                  <Input disabled={dis} type="number" min={0} step={0.01} value={r.output} onChange={(e) => setPriceRows(priceRows.map((x, j) => (j === i ? { ...x, output: num(e.target.value) } : x)))} aria-label="Output price" />
                  <Button size="icon" variant="ghost" disabled={dis} onClick={() => setPriceRows(priceRows.filter((_, j) => j !== i))} aria-label="Remove">×</Button>
                </div>
              ))}
              <Button size="sm" variant="ghost" disabled={dis} onClick={() => setPriceRows([...priceRows, { model: "", input: 0, output: 0 }])}><Plus />Add price</Button>
              <details className="mt-1 text-xs text-muted"><summary className="cursor-pointer">Built-in price list</summary><ul className="mt-1">{Object.entries(p.defaultPrices).map(([m, v]) => <li key={m} className="font-mono">{m}: ${v.input} / ${v.output}</li>)}</ul><p className="mt-1">Anthropic prices current as of Nov 2026; verify OpenAI/Gemini prices against provider pages.</p></details>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="accent" disabled={dis} onClick={() => save("ai", { ...ai, priceOverrides: Object.fromEntries(priceRows.filter((r) => r.model).map((r) => [r.model, { input: r.input, output: r.output }])) })}>Save AI settings</Button>
              <Button variant="outline" disabled={dis} onClick={() => run(() => testAiConnection(), "Connection test finished", (r) => { if (r.ok && r.data) setTestResults(r.data); })}>Test connection</Button>
            </div>
            <p className="text-[11px] text-muted">Test connection uses the <em>saved</em> settings and makes one tiny request per model.</p>
            {testResults ? (
              <ul className="flex flex-col gap-1 text-xs">
                {testResults.map((t) => (
                  <li key={t.tier} className="flex items-start gap-2">
                    <Status ok={t.ok} label={t.ok ? "OK" : "Failed"} />
                    <span><span className="font-medium">{t.tier}</span> <span className="font-mono">{t.model}</span>: {t.detail}</span>
                  </li>
                ))}
              </ul>
            ) : null}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Research sources</CardTitle></CardHeader>
          <CardContent className="flex flex-col gap-3">
            <Table>
              <THead><tr><TH>Web search provider</TH><TH>Server key</TH><TH>Status</TH></tr></THead>
              <tbody>{p.searchProviders.map((x) => <TR key={x.id}><TD>{x.label}</TD><TD className="font-mono text-xs">{x.envVar}</TD><TD><Status ok={x.configured} /></TD></TR>)}</tbody>
            </Table>
            <Field label="Search provider">
              <NativeSelect disabled={dis} value={search.provider} onChange={(e) => setSearch({ ...search, provider: e.target.value as typeof search.provider })}>
                <option value="auto">Automatic (first configured)</option>
                <option value="tavily">Tavily</option><option value="brave">Brave</option><option value="serper">Serper</option>
                <option value="none">None (official sources only)</option>
              </NativeSelect>
            </Field>
            <div className="grid grid-cols-2 gap-2 text-sm">
              {([["useGovUk", "GOV.UK search"], ["useContractsFinder", "Contracts Finder"], ["useFindATender", "Find a Tender"], ["useCompaniesHouse", "Companies House"]] as const).map(([k, l]) => (
                <label key={k} className="flex items-center gap-2"><Switch disabled={dis} checked={search[k]} onCheckedChange={(c) => setSearch({ ...search, [k]: c })} />{l}</label>
              ))}
            </div>
            <Field label="Search result cache (hours)"><Input disabled={dis} type="number" min={0} value={search.cacheHours} onChange={(e) => setSearch({ ...search, cacheHours: num(e.target.value) })} /></Field>
            <p className="text-xs text-muted">robots.txt is always respected. Access controls, CAPTCHAs and logins are never bypassed.</p>
            <Button className="self-start" variant="accent" disabled={dis} onClick={() => save("search", search)}>Save source settings</Button>
            <div className="border-t border-border pt-3">
              <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">Data source adapters</div>
              <ul className="flex flex-col gap-1.5 text-xs">
                {p.adapters.map((a) => (
                  <li key={a.id} className="flex items-start gap-2">
                    <Badge tone={a.status === "active" ? "positive" : a.status === "not_available" ? "negative" : "warning"}>{a.status.replace("_", " ")}</Badge>
                    <span><span className="font-medium">{a.label}</span> — {a.notes}{a.envVar ? <span className="font-mono text-muted"> ({a.envVar})</span> : null}</span>
                  </li>
                ))}
              </ul>
            </div>
          </CardContent>
        </Card>
      </TabsContent>

      <TabsContent value="budgets" className="grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Spending limits</CardTitle></CardHeader>
          <CardContent className="flex flex-col gap-3">
            <div className="grid grid-cols-2 gap-3">
              <Stat label="Spent today" value={formatGbp(p.spend.today, { decimals: 2 })} sub={`Limit ${formatGbp(budgets.dailyLimitGbp, { decimals: 2 })}`} tone={p.spend.today > budgets.dailyLimitGbp * 0.8 ? "warning" : undefined} />
              <Stat label="Spent this month" value={formatGbp(p.spend.month, { decimals: 2 })} sub={`Limit ${formatGbp(budgets.monthlyLimitGbp, { decimals: 2 })}`} tone={p.spend.month > budgets.monthlyLimitGbp * 0.8 ? "warning" : undefined} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Daily limit (£)"><Input disabled={dis} type="number" min={0} step={0.5} value={budgets.dailyLimitGbp} onChange={(e) => setBudgets({ ...budgets, dailyLimitGbp: num(e.target.value) })} /></Field>
              <Field label="Monthly limit (£)"><Input disabled={dis} type="number" min={0} step={1} value={budgets.monthlyLimitGbp} onChange={(e) => setBudgets({ ...budgets, monthlyLimitGbp: num(e.target.value) })} /></Field>
              <Field label="Default per-job budget (£)"><Input disabled={dis} type="number" min={0} step={0.5} value={budgets.perJobDefaultGbp} onChange={(e) => setBudgets({ ...budgets, perJobDefaultGbp: num(e.target.value) })} /></Field>
              <Field label="Manual approval above (£ estimate)"><Input disabled={dis} type="number" min={0} step={0.5} value={budgets.approvalThresholdGbp} onChange={(e) => setBudgets({ ...budgets, approvalThresholdGbp: num(e.target.value) })} /></Field>
            </div>
            <p className="text-xs text-muted">Every AI call is checked against the job budget and the daily/monthly limits before it is made. Jobs pause (not fail) when a limit is reached.</p>
            <Button className="self-start" variant="accent" disabled={dis} onClick={() => save("budgets", budgets)}>Save limits</Button>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Spend, last 30 days</CardTitle></CardHeader>
          <CardContent>{p.spendByDay.length ? <SpendChart data={p.spendByDay} /> : <p className="text-sm text-muted">No usage recorded.</p>}</CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Usage by provider and model (30 days)</CardTitle></CardHeader>
          <Table>
            <THead><tr><TH>Provider / model</TH><TH className="text-right">Calls</TH><TH className="text-right">Cached</TH><TH className="text-right">Tokens in/out</TH><TH className="text-right">Cost</TH></tr></THead>
            <tbody>{p.usageByModel.map((u) => <TR key={u.key}><TD className="text-xs">{u.key}</TD><TD className="text-right tabular text-xs">{u.calls}</TD><TD className="text-right tabular text-xs">{u.cached}</TD><TD className="text-right tabular text-xs">{formatNumber(u.tokensIn)} / {formatNumber(u.tokensOut)}</TD><TD className="text-right tabular text-xs">{formatGbp(u.gbp, { decimals: 3 })}</TD></TR>)}</tbody>
          </Table>
        </Card>
        <Card>
          <CardHeader><CardTitle>Estimated vs actual cost by job</CardTitle></CardHeader>
          <Table>
            <THead><tr><TH>Job</TH><TH>Status</TH><TH className="text-right">Estimate</TH><TH className="text-right">Actual</TH></tr></THead>
            <tbody>{p.jobs.map((j) => <TR key={j.id}><TD className="max-w-xs truncate text-xs"><a className="hover:text-accent" href={`/jobs/${j.id}`}>{j.objective}</a></TD><TD><JobStatusBadge status={j.status} /></TD><TD className="text-right tabular text-xs">{formatGbp(j.estimated_cost_gbp, { decimals: 3 })}</TD><TD className="text-right tabular text-xs">{formatGbp(j.actual_cost_gbp, { decimals: 3 })}</TD></TR>)}</tbody>
          </Table>
        </Card>
      </TabsContent>

      <TabsContent value="scoring" className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
        <Card>
          <CardHeader>
            <div><CardTitle>Market Opportunity Index criteria</CardTitle><p className="text-xs text-muted">Each criterion is scored 0–10; weights are normalised, so they need not sum to 100. Saving recalculates all opportunities (audited).</p></div>
            <Badge tone={weightSum === 100 ? "positive" : "warning"}>Total weight {weightSum}</Badge>
          </CardHeader>
          <CardContent className="flex flex-col gap-2">
            {criteria.map((c, i) => (
              <div key={c.id ?? `new-${i}`} className="grid grid-cols-[minmax(0,1fr)_80px_64px] items-start gap-2 border-b border-border pb-2 last:border-0 md:grid-cols-[160px_minmax(0,1fr)_80px_64px]">
                <div className="flex flex-col gap-1">
                  <Input disabled={dis} value={c.label} onChange={(e) => setCriteria(criteria.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} aria-label="Label" />
                  {c.id ? <span className="font-mono text-[10px] text-muted">{c.key}</span> : <Input disabled={dis} value={c.key} placeholder="key_name" onChange={(e) => setCriteria(criteria.map((x, j) => (j === i ? { ...x, key: e.target.value } : x)))} aria-label="Key" />}
                </div>
                <Textarea disabled={dis} className="hidden min-h-14 md:block" value={c.description} onChange={(e) => setCriteria(criteria.map((x, j) => (j === i ? { ...x, description: e.target.value } : x)))} aria-label="Description" />
                <Field label="Weight %"><Input disabled={dis} type="number" min={0} max={100} value={c.weight} onChange={(e) => setCriteria(criteria.map((x, j) => (j === i ? { ...x, weight: num(e.target.value) } : x)))} /></Field>
                <label className="flex flex-col items-center gap-1 text-[11px] text-muted">Active<Switch disabled={dis} checked={c.active} onCheckedChange={(v) => setCriteria(criteria.map((x, j) => (j === i ? { ...x, active: v } : x)))} /></label>
              </div>
            ))}
            <div className="flex gap-2">
              <Button size="sm" variant="ghost" disabled={dis} onClick={() => setCriteria([...criteria, { key: "", label: "New criterion", description: "", weight: 5, active: true, sort_order: criteria.length + 1 }])}><Plus />Add criterion</Button>
              <Button variant="accent" disabled={dis} onClick={() => run(() => saveCriteria(criteria.map((c, i) => ({ ...c, sort_order: i + 1 }))), "Criteria saved; recalculation queued")}>Save criteria</Button>
            </div>
          </CardContent>
        </Card>
        <Card className="self-start">
          <CardHeader><CardTitle>Classification thresholds</CardTitle></CardHeader>
          <CardContent className="flex flex-col gap-3">
            <Field label="High priority ≥"><Input disabled={dis} type="number" value={scoring.high} onChange={(e) => setScoring({ ...scoring, high: num(e.target.value) })} /></Field>
            <Field label="Investigate further ≥"><Input disabled={dis} type="number" value={scoring.investigate} onChange={(e) => setScoring({ ...scoring, investigate: num(e.target.value) })} /></Field>
            <Field label="Weak opportunity ≥ (below = low priority)"><Input disabled={dis} type="number" value={scoring.weak} onChange={(e) => setScoring({ ...scoring, weak: num(e.target.value) })} /></Field>
            <Field label="Minimum evidenced weight to classify (%)" hint="Below this coverage an opportunity is “Insufficient evidence” whatever its score"><Input disabled={dis} type="number" value={scoring.minCoverage} onChange={(e) => setScoring({ ...scoring, minCoverage: num(e.target.value) })} /></Field>
            <Field label="Material score change for alerts (points)"><Input disabled={dis} type="number" value={scoring.scoreChangeAlertThreshold} onChange={(e) => setScoring({ ...scoring, scoreChangeAlertThreshold: num(e.target.value) })} /></Field>
            <Button className="self-start" variant="accent" disabled={dis} onClick={() => save("scoring", scoring)}>Save thresholds</Button>
          </CardContent>
        </Card>
      </TabsContent>

      <TabsContent value="gates">
        <Card className="max-w-2xl">
          <CardHeader><div><CardTitle>Validation gates</CardTitle><p className="text-xs text-muted">Starting hypotheses, not universal scientific requirements. All must be met (or overridden with a recorded justification) before an opportunity is marked validated.</p></div></CardHeader>
          <CardContent className="grid gap-3 md:grid-cols-2">
            <Field label="Relevant customer discovery conversations"><Input disabled={dis} type="number" min={0} value={gates.minDiscoveryConversations} onChange={(e) => setGates({ ...gates, minDiscoveryConversations: num(e.target.value) })} /></Field>
            <Field label="Independent customers confirming the problem"><Input disabled={dis} type="number" min={0} value={gates.minProblemConfirmations} onChange={(e) => setGates({ ...gates, minProblemConfirmations: num(e.target.value) })} /></Field>
            <Field label="Customers demonstrating willingness to pay"><Input disabled={dis} type="number" min={0} value={gates.minWillingToPay} onChange={(e) => setGates({ ...gates, minWillingToPay: num(e.target.value) })} /></Field>
            <Field label="Paid pilots"><Input disabled={dis} type="number" min={0} value={gates.minPaidPilots} onChange={(e) => setGates({ ...gates, minPaidPilots: num(e.target.value) })} /></Field>
            <Field label="Minimum delivery margin (%)"><Input disabled={dis} type="number" min={0} max={100} value={gates.minDeliveryMarginPct} onChange={(e) => setGates({ ...gates, minDeliveryMarginPct: num(e.target.value) })} /></Field>
            <div className="md:col-span-2"><Button variant="accent" disabled={dis} onClick={() => save("validation_gates", gates)}>Save gates</Button></div>
          </CardContent>
        </Card>
      </TabsContent>

      <TabsContent value="commercial">
        <Card className="max-w-3xl">
          <CardHeader><div><CardTitle>FirstLight commercial model</CardTitle><p className="text-xs text-muted">Hypotheses until validated. Used by FirstLight research mode, the Commercial Analyst and Financial Modelling.</p></div></CardHeader>
          <CardContent className="grid gap-3 md:grid-cols-3">
            <Field label="AI audit price (£)"><Input disabled={dis} type="number" value={commercial.auditPrice} onChange={(e) => setCommercial({ ...commercial, auditPrice: num(e.target.value) })} /></Field>
            <Field label="Current build price (£)"><Input disabled={dis} type="number" value={commercial.currentBuildPrice} onChange={(e) => setCommercial({ ...commercial, currentBuildPrice: num(e.target.value) })} /></Field>
            <Field label="Current monthly support (£)"><Input disabled={dis} type="number" value={commercial.currentRetainer} onChange={(e) => setCommercial({ ...commercial, currentRetainer: num(e.target.value) })} /></Field>
            <Field label="Current clients per year"><Input disabled={dis} type="number" value={commercial.currentClientsPerYear} onChange={(e) => setCommercial({ ...commercial, currentClientsPerYear: num(e.target.value) })} /></Field>
            <Field label="Target build price (£)"><Input disabled={dis} type="number" value={commercial.targetBuildPrice} onChange={(e) => setCommercial({ ...commercial, targetBuildPrice: num(e.target.value) })} /></Field>
            <Field label="Target managed support (£/month)"><Input disabled={dis} type="number" value={commercial.targetRetainer} onChange={(e) => setCommercial({ ...commercial, targetRetainer: num(e.target.value) })} /></Field>
            <Field label="Target clients per year"><Input disabled={dis} type="number" value={commercial.targetClientsPerYear} onChange={(e) => setCommercial({ ...commercial, targetClientsPerYear: num(e.target.value) })} /></Field>
            <Field label="Standardisation target (%)"><Input disabled={dis} type="number" value={commercial.standardisationTargetPct} onChange={(e) => setCommercial({ ...commercial, standardisationTargetPct: num(e.target.value) })} /></Field>
            <Field label="Founder hours per week"><Input disabled={dis} type="number" value={commercial.founderWeeklyHours} onChange={(e) => setCommercial({ ...commercial, founderWeeklyHours: num(e.target.value) })} /></Field>
            <Field label="Business context given to AI agents" className="md:col-span-3"><Textarea disabled={dis} value={commercial.businessContext} onChange={(e) => setCommercial({ ...commercial, businessContext: e.target.value })} /></Field>
            <div><Button variant="accent" disabled={dis} onClick={() => save("commercial", commercial)}>Save commercial model</Button></div>
          </CardContent>
        </Card>
      </TabsContent>

      <TabsContent value="team" className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
        <Card>
          <CardHeader><CardTitle>Members</CardTitle><span className="text-xs text-muted">Invite-only. Public registration is disabled.</span></CardHeader>
          <Table>
            <THead><tr><TH>Member</TH><TH>Role</TH><TH>Last sign-in</TH><TH /></tr></THead>
            <tbody>
              {p.members.map((m) => (
                <TR key={m.user_id}>
                  <TD><div className="font-medium">{m.display_name ?? m.email}</div><div className="text-xs text-muted">{m.email}</div></TD>
                  <TD>
                    {p.isAdmin && m.user_id !== p.currentUserId ? (
                      <NativeSelect className="w-28" value={m.role} disabled={pending} onChange={(e) => run(() => updateMemberRole(m.user_id, e.target.value as never), "Role updated")}>
                        {(p.isOwner ? ["owner", "admin", "analyst", "viewer"] : ["admin", "analyst", "viewer"]).map((r) => <option key={r}>{r}</option>)}
                      </NativeSelect>
                    ) : <Badge tone="neutral">{m.role}</Badge>}
                  </TD>
                  <TD className="text-xs text-muted">{m.last_sign_in_at ? relativeTime(m.last_sign_in_at) : "Invited"}</TD>
                  <TD>{p.isAdmin && m.user_id !== p.currentUserId ? <Button size="sm" variant="ghost" disabled={pending} onClick={() => { if (confirm(`Remove ${m.email}?`)) run(() => removeMember(m.user_id), "Removed"); }}>Remove</Button> : null}</TD>
                </TR>
              ))}
              {!p.isAdmin ? <TR><TD colSpan={4} className="text-xs text-muted">Only administrators can view the member list.</TD></TR> : null}
            </tbody>
          </Table>
        </Card>
        {p.isAdmin ? (
          <Card className="self-start">
            <CardHeader><CardTitle>Invite a member</CardTitle></CardHeader>
            <CardContent className="flex flex-col gap-3">
              <Field label="Email"><Input type="email" value={invite.email} onChange={(e) => setInvite({ ...invite, email: e.target.value })} /></Field>
              <Field label="Role"><NativeSelect value={invite.role} onChange={(e) => setInvite({ ...invite, role: e.target.value as typeof invite.role })}><option value="admin">Admin</option><option value="analyst">Analyst</option><option value="viewer">Viewer (read-only)</option></NativeSelect></Field>
              <Button variant="accent" disabled={pending || !invite.email} onClick={() => run(() => inviteMember(invite.email, invite.role), "Invitation sent", (r) => r.ok && setInvite({ ...invite, email: "" }))}>Send invite</Button>
              <p className="text-[11px] text-muted">Invited users receive an email link to set a password. Configure the Supabase invite template to point at {p.appUrl || "APP_URL"}/auth/confirm (see README).</p>
            </CardContent>
          </Card>
        ) : null}
      </TabsContent>

      <TabsContent value="integrations" className="grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader><div><CardTitle>FirstLight Outreach</CardTitle><p className="text-xs text-muted">Export ideal customer profiles; receive conversation outcomes back as customer-validated evidence. The Outreach application is not modified.</p></div></CardHeader>
          <CardContent className="flex flex-col gap-3 text-sm">
            <ol className="list-decimal space-y-1 pl-4 text-xs">
              <li>Shortlist an opportunity and open it.</li>
              <li>Download the ICP as JSON or CSV (<span className="font-mono">/api/integrations/outreach/icp/&lt;opportunity-id&gt;?format=json|csv</span>). Fields map to Outreach&apos;s <span className="font-mono">flo_prospects</span> (industry, company_size, region, job title).</li>
              <li>Outreach POSTs outcomes to <span className="font-mono">{p.appUrl || ""}/api/integrations/outreach/feedback</span> with <span className="font-mono">Authorization: Bearer &lt;token&gt;</span>.</li>
              <li>Outcomes become customer-validated evidence and interviews; the opportunity is re-scored.</li>
            </ol>
            <pre className="overflow-x-auto rounded bg-surface-2 p-2 text-[11px]">{`{
  "opportunity_id": "uuid",
  "external_id": "outreach-msg-123",
  "outcome": "problem_confirmed",
  "organisation_name": "Example Ltd",
  "contact_role": "Practice Manager",
  "willingness_to_pay": "strong_interest",
  "current_spend_gbp": 2400,
  "notes": "Chases documents weekly"
}`}</pre>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Integration tokens</CardTitle></CardHeader>
          <CardContent className="flex flex-col gap-3">
            {newToken ? (
              <Notice tone="warning">
                Copy this token now — it will not be shown again:
                <div className="mt-1 flex items-center gap-2"><code className="break-all rounded bg-surface px-1 py-0.5 text-[11px] text-foreground">{newToken}</code><Button size="icon" variant="ghost" aria-label="Copy" onClick={() => { void navigator.clipboard.writeText(newToken); toast.success("Copied"); }}><Copy /></Button></div>
              </Notice>
            ) : null}
            {p.isAdmin ? (
              <div className="flex gap-2"><Input value={tokenName} onChange={(e) => setTokenName(e.target.value)} /><Button variant="accent" disabled={pending} onClick={() => run(() => createIntegrationToken(tokenName), "Token created", (r) => { if (r.ok && r.data) setNewToken(r.data); })}>Create</Button></div>
            ) : null}
            <Table>
              <THead><tr><TH>Name</TH><TH>Created</TH><TH>Last used</TH><TH /></tr></THead>
              <tbody>{p.tokens.map((t) => (
                <TR key={t.id}>
                  <TD>{t.name}{t.revoked_at ? <Badge tone="negative" className="ml-1">revoked</Badge> : null}</TD><TD className="text-xs">{formatDate(t.created_at)}</TD><TD className="text-xs">{t.last_used_at ? relativeTime(t.last_used_at) : "Never"}</TD>
                  <TD>{p.isAdmin && !t.revoked_at ? <Button size="sm" variant="ghost" onClick={() => run(() => revokeIntegrationToken(t.id), "Revoked")}>Revoke</Button> : null}</TD>
                </TR>
              ))}</tbody>
            </Table>
          </CardContent>
        </Card>
      </TabsContent>

      <TabsContent value="privacy" className="grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Data protection (UK GDPR / PECR)</CardTitle></CardHeader>
          <CardContent className="flex flex-col gap-3 text-sm">
            <label className="flex items-start gap-2"><Switch disabled={dis} checked={privacy.sendCustomerDataToAi} onCheckedChange={(c) => setPrivacy({ sendCustomerDataToAi: c })} /><span>Allow customer interview content to be sent to AI providers <span className="block text-xs text-muted">Off by default. Currently no feature sends interview or contact data to AI providers; this switch is a guard for future features.</span></span></label>
            <Button className="self-start" variant="accent" disabled={dis} onClick={() => save("privacy", privacy)}>Save</Button>
            <ul className="list-disc pl-4 text-xs text-muted">
              <li>Customer contact details are stored only in validation records, protected by row-level security, and excluded from reports and AI prompts.</li>
              <li>Record consent before storing contact details. PECR applies to electronic marketing to individuals and sole traders.</li>
              <li>Backups: enable Supabase point-in-time recovery or daily backups on your project (see README → Backup and recovery).</li>
            </ul>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Email alerts</CardTitle><Status ok={p.emailReady} label={p.emailReady ? "Email provider configured" : "RESEND_API_KEY / ALERT_EMAIL_FROM not set"} /></CardHeader>
          <CardContent className="flex flex-col gap-3">
            <label className="flex items-center gap-2 text-sm"><Switch disabled={dis} checked={email.enabled} onCheckedChange={(c) => setEmail({ ...email, enabled: c })} />Send alert digests by email</label>
            <Field label="Recipients (comma-separated)"><Input disabled={dis} value={email.recipients.join(", ")} onChange={(e) => setEmail({ ...email, recipients: e.target.value.split(",").map((x) => x.trim()).filter(Boolean) })} /></Field>
            <Field label="Minimum severity"><NativeSelect disabled={dis} value={email.minSeverity} onChange={(e) => setEmail({ ...email, minSeverity: e.target.value as typeof email.minSeverity })}><option value="info">Info</option><option value="warning">Warning</option><option value="critical">Critical</option></NativeSelect></Field>
            <Button className="self-start" variant="accent" disabled={dis} onClick={() => save("email", email)}>Save email settings</Button>
          </CardContent>
        </Card>
        {p.isAdmin && !p.isDemo ? (
          <Card>
            <CardHeader><div><CardTitle>Demo data</CardTitle><p className="text-xs text-muted">Creates a separate, clearly labelled demo workspace for testing the interface. It never mixes with real research.</p></div></CardHeader>
            <CardContent><Button variant="outline" disabled={pending} onClick={() => run(() => createDemoWorkspace(), "Demo workspace created", (r) => { if (r.ok) router.push("/"); })}>Create demo workspace</Button></CardContent>
          </Card>
        ) : null}
      </TabsContent>
    </Tabs>
  );
}
