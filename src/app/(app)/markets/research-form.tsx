"use client";

import { useActionState, useState } from "react";
import { Bot, Briefcase, SlidersHorizontal } from "lucide-react";
import { Button, Field, Input, NativeSelect, Notice, Textarea } from "@/components/ui/primitives";
import { cn, formatGbp } from "@/lib/utils";
import { COMPANY_SIZES, INITIAL_INDUSTRIES, TURNOVER_BANDS, UK_REGIONS } from "@/lib/constants";
import { startResearch, type ActionState } from "./actions";

const MODES = [
  { id: "firstlight", label: "FirstLight AI", icon: Bot, text: "AI automation, process improvement and productised consultancy opportunities." },
  { id: "general", label: "General business", icon: Briefcase, text: "Profitable opportunities regardless of industry or technology." },
  { id: "custom", label: "Custom research", icon: SlidersHorizontal, text: "Your own objective, constraints and opportunity criteria." },
] as const;

export function ResearchForm({
  markets,
  estimates,
  approvalThreshold,
  providerReady,
  searchReady,
  canWrite,
}: {
  markets: { id: string; name: string }[];
  estimates: Record<"quick" | "standard" | "deep", number>;
  approvalThreshold: number;
  providerReady: boolean;
  searchReady: boolean;
  canWrite: boolean;
}) {
  const [state, action, pending] = useActionState<ActionState, FormData>(startResearch, undefined);
  const [mode, setMode] = useState<(typeof MODES)[number]["id"]>("firstlight");
  const [depth, setDepth] = useState<"quick" | "standard" | "deep">("standard");
  const [marketId, setMarketId] = useState("");

  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="mode" value={mode} />
      <input type="hidden" name="depth" value={depth} />
      <div className="grid gap-2 sm:grid-cols-3">
        {MODES.map((m) => (
          <button
            type="button"
            key={m.id}
            onClick={() => setMode(m.id)}
            className={cn(
              "flex flex-col gap-1 rounded-md border px-3 py-2 text-left transition-colors cursor-pointer",
              mode === m.id ? "border-accent bg-accent-soft" : "border-border hover:bg-surface-2",
            )}
            aria-pressed={mode === m.id}
          >
            <span className="flex items-center gap-1.5 text-sm font-medium"><m.icon className="size-4 text-accent" />{m.label}</span>
            <span className="text-xs text-muted">{m.text}</span>
          </button>
        ))}
      </div>

      <Field label="Research objective" hint="Be specific: a customer segment and an expensive problem produce better opportunities than an industry name.">
        <Textarea
          name="objective"
          required
          minLength={10}
          placeholder="e.g. Find expensive, recurring administrative problems in UK accountancy practices with 5–30 staff that could be solved with productised AI automation."
        />
      </Field>

      <div className="grid gap-3 md:grid-cols-3">
        <Field label="Existing market">
          <NativeSelect name="marketId" value={marketId} onChange={(e) => setMarketId(e.target.value)}>
            <option value="">— New market —</option>
            {markets.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </NativeSelect>
        </Field>
        {!marketId ? (
          <>
            <Field label="Market name (optional)"><Input name="marketName" placeholder="Auto-generated if blank" /></Field>
            <Field label="Industry">
              <Input name="industry" list="industries" placeholder="e.g. Accountancy" />
              <datalist id="industries">{INITIAL_INDUSTRIES.map((i) => <option key={i} value={i} />)}</datalist>
            </Field>
            <Field label="Sub-industry"><Input name="subIndustry" placeholder="e.g. Small practices" /></Field>
            <Field label="Business model"><Input name="businessModel" placeholder="e.g. Recurring compliance services" /></Field>
            <Field label="Customer segment"><Input name="customerSegment" placeholder="e.g. Practices with 5–30 staff" /></Field>
          </>
        ) : null}
        <Field label="Specific operational problem" className="md:col-span-3"><Input name="problem" placeholder="e.g. Chasing clients for documents before deadlines" /></Field>
      </div>

      <details className="rounded-md border border-border px-3 py-2" open={mode === "custom"}>
        <summary className="cursor-pointer text-sm font-medium">Research filters</summary>
        <div className="mt-3 grid gap-3 md:grid-cols-4">
          <Field label="Country / region">
            <NativeSelect name="region" defaultValue="United Kingdom">{UK_REGIONS.map((r) => <option key={r}>{r}</option>)}</NativeSelect>
          </Field>
          <Field label="Company size">
            <NativeSelect name="companySize" defaultValue=""><option value="">Any</option>{COMPANY_SIZES.map((r) => <option key={r}>{r}</option>)}</NativeSelect>
          </Field>
          <Field label="Annual turnover">
            <NativeSelect name="turnover" defaultValue=""><option value="">Any</option>{TURNOVER_BANDS.map((r) => <option key={r}>{r}</option>)}</NativeSelect>
          </Field>
          <Field label="Available investment capital"><Input name="capital" placeholder="e.g. £5,000" /></Field>
          <Field label="Founder time (hours/week)"><Input name="founderHours" placeholder="e.g. 15" /></Field>
          <Field label="Technical complexity">
            <NativeSelect name="complexity" defaultValue=""><option value="">Any</option><option>Low</option><option>Medium</option><option>High</option></NativeSelect>
          </Field>
          <Field label="Desired revenue"><Input name="desiredRevenue" placeholder="e.g. £100k/year" /></Field>
          <Field label="Recurring revenue preference">
            <NativeSelect name="recurringPreference" defaultValue=""><option value="">No preference</option><option>Essential</option><option>Preferred</option><option>Not required</option></NativeSelect>
          </Field>
          <Field label="Risk tolerance">
            <NativeSelect name="riskTolerance" defaultValue=""><option value="">Any</option><option>Low</option><option>Medium</option><option>High</option></NativeSelect>
          </Field>
        </div>
        {mode === "custom" ? (
          <div className="mt-3 grid gap-3 md:grid-cols-2">
            <Field label="Constraints"><Textarea name="constraints" placeholder="e.g. No regulated advice; must be deliverable remotely" /></Field>
            <Field label="Opportunity criteria"><Textarea name="criteria" placeholder="e.g. Minimum £5k contract value; buyers already paying for a workaround" /></Field>
          </div>
        ) : null}
      </details>

      <div className="grid gap-2 sm:grid-cols-3">
        {(["quick", "standard", "deep"] as const).map((d) => (
          <button
            key={d}
            type="button"
            onClick={() => setDepth(d)}
            aria-pressed={depth === d}
            className={cn("rounded-md border px-3 py-2 text-left cursor-pointer", depth === d ? "border-accent bg-accent-soft" : "border-border hover:bg-surface-2")}
          >
            <div className="flex items-center justify-between text-sm font-medium">
              <span>{d === "quick" ? "Quick Scan" : d === "standard" ? "Standard Research" : "Deep Research"}</span>
              <span className="text-xs tabular text-muted">est. {formatGbp(estimates[d], { decimals: 2 })}</span>
            </div>
            {estimates[d] > approvalThreshold ? <div className="text-[11px] text-warning">Requires manual approval</div> : null}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <Field label="Job budget override (£)" className="w-48"><Input name="budget" type="number" step="0.5" min="0.5" max="500" placeholder="Default" /></Field>
        <Button type="submit" variant="accent" disabled={pending || !canWrite || !providerReady}>
          {pending ? "Starting…" : "Start research"}
        </Button>
      </div>
      {!providerReady ? <Notice tone="warning">No AI provider is configured. Add an API key on the server (Settings → AI &amp; research shows what is required). Research cannot run without one.</Notice> : null}
      {providerReady && !searchReady ? (
        <Notice tone="info">No web search provider is configured; research will use the official UK sources only (GOV.UK, Contracts Finder, Find a Tender, Companies House if keyed). Coverage will be limited.</Notice>
      ) : null}
      {state?.error ? <Notice tone="negative">{state.error}</Notice> : null}
    </form>
  );
}
