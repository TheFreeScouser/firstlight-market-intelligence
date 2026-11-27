"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Card, CardContent, Field, Input, NativeSelect } from "@/components/ui/primitives";
import { EasyMoneyMatrix, SERIES, type MatrixPoint } from "@/components/charts/charts";
import { QUADRANT_LABELS, quadrantOf, type Quadrant } from "@/lib/domain/matrix";
import { STAGE_LABELS, type ValidationStage } from "@/lib/domain/validation";
import { formatGbp } from "@/lib/utils";

export interface MatrixOpp {
  id: string;
  name: string;
  industry: string;
  geography: string;
  ease: number | null;
  money: number | null;
  profit: number | null;
  arr: number | null;
  build: number | null;
  capital: number | null;
  founderHours: number | null;
  confidence: number;
  score: number | null;
  stage: string;
}

const SIZE_METRICS = { profit: "Annual profit potential", arr: "Recurring revenue (ARR per client)", build: "Build price" } as const;

export function MatrixExplorer({ opps }: { opps: MatrixOpp[] }) {
  const [industry, setIndustry] = useState("");
  const [region, setRegion] = useState("");
  const [stage, setStage] = useState("");
  const [maxCapital, setMaxCapital] = useState("");
  const [maxHours, setMaxHours] = useState("");
  const [minRevenue, setMinRevenue] = useState("");
  const [minConfidence, setMinConfidence] = useState("0");
  const [minScore, setMinScore] = useState("0");
  const [colourBy, setColourBy] = useState<"industry" | "stage">("industry");
  const [sizeBy, setSizeBy] = useState<keyof typeof SIZE_METRICS>("profit");

  const filtered = useMemo(
    () =>
      opps.filter(
        (o) =>
          o.ease !== null &&
          o.money !== null &&
          (!industry || o.industry === industry) &&
          (!region || o.geography === region) &&
          (!stage || o.stage === stage) &&
          (!maxCapital || o.capital === null || o.capital <= Number(maxCapital)) &&
          (!maxHours || o.founderHours === null || o.founderHours <= Number(maxHours)) &&
          (!minRevenue || (o.profit ?? 0) >= Number(minRevenue)) &&
          o.confidence >= Number(minConfidence) &&
          (o.score ?? 0) >= Number(minScore),
      ),
    [opps, industry, region, stage, maxCapital, maxHours, minRevenue, minConfidence, minScore],
  );

  const groups = [...new Set(filtered.map((o) => (colourBy === "industry" ? o.industry : o.stage)))];
  const colourOf = (g: string) => SERIES[groups.indexOf(g) % SERIES.length];
  const points: MatrixPoint[] = filtered.map((o) => {
    const g = colourBy === "industry" ? o.industry : o.stage;
    const size = o[sizeBy];
    return {
      id: o.id,
      name: o.name,
      x: o.money!,
      y: o.ease!,
      z: size && size > 0 ? size : 1,
      group: g,
      colour: colourOf(g),
      meta: `${SIZE_METRICS[sizeBy]}: ${size ? formatGbp(size, { compact: true }) : "unknown"} · evidence ${o.confidence.toFixed(0)}/100`,
    };
  });
  const legend = groups.map((g) => ({ label: colourBy === "stage" ? STAGE_LABELS[g as ValidationStage] ?? g : g, colour: colourOf(g) }));
  const uniq = (k: "industry" | "geography" | "stage") => [...new Set(opps.map((o) => o[k]))].sort();
  const byQuadrant = (q: Quadrant) => filtered.filter((o) => quadrantOf(o.ease!, o.money!) === q);

  return (
    <div className="grid gap-4 xl:grid-cols-[260px_minmax(0,1fr)]">
      <Card className="self-start">
        <CardContent className="flex flex-col gap-3">
          <Field label="Industry"><NativeSelect value={industry} onChange={(e) => setIndustry(e.target.value)}><option value="">All</option>{uniq("industry").map((x) => <option key={x}>{x}</option>)}</NativeSelect></Field>
          <Field label="Region"><NativeSelect value={region} onChange={(e) => setRegion(e.target.value)}><option value="">All</option>{uniq("geography").map((x) => <option key={x}>{x}</option>)}</NativeSelect></Field>
          <Field label="Validation stage"><NativeSelect value={stage} onChange={(e) => setStage(e.target.value)}><option value="">All</option>{uniq("stage").map((x) => <option key={x} value={x}>{STAGE_LABELS[x as ValidationStage] ?? x}</option>)}</NativeSelect></Field>
          <Field label="Max required capital (£)"><Input type="number" min={0} value={maxCapital} onChange={(e) => setMaxCapital(e.target.value)} /></Field>
          <Field label="Max founder hours / client"><Input type="number" min={0} value={maxHours} onChange={(e) => setMaxHours(e.target.value)} /></Field>
          <Field label="Min annual profit potential (£)"><Input type="number" min={0} value={minRevenue} onChange={(e) => setMinRevenue(e.target.value)} /></Field>
          <Field label={`Min evidence confidence: ${minConfidence}`}><input type="range" min={0} max={100} value={minConfidence} onChange={(e) => setMinConfidence(e.target.value)} className="accent-[var(--accent)]" /></Field>
          <Field label={`Min opportunity score: ${minScore}`}><input type="range" min={0} max={100} value={minScore} onChange={(e) => setMinScore(e.target.value)} className="accent-[var(--accent)]" /></Field>
          <Field label="Colour by"><NativeSelect value={colourBy} onChange={(e) => setColourBy(e.target.value as "industry" | "stage")}><option value="industry">Industry</option><option value="stage">Validation status</option></NativeSelect></Field>
          <Field label="Bubble size"><NativeSelect value={sizeBy} onChange={(e) => setSizeBy(e.target.value as keyof typeof SIZE_METRICS)}>{Object.entries(SIZE_METRICS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</NativeSelect></Field>
        </CardContent>
      </Card>
      <div className="flex min-w-0 flex-col gap-4">
        <Card><CardContent>{points.length ? <EasyMoneyMatrix points={points} legend={legend} /> : <p className="py-24 text-center text-sm text-muted">No opportunities match these filters.</p>}</CardContent></Card>
        <div className="grid gap-3 md:grid-cols-2">
          {(["easy_high", "hard_high", "easy_low", "hard_low"] as Quadrant[]).map((q) => (
            <Card key={q}>
              <CardContent>
                <div className="mb-1 text-sm font-semibold">{QUADRANT_LABELS[q]} <span className="text-xs font-normal text-muted">({byQuadrant(q).length})</span></div>
                <ul className="flex flex-col gap-0.5 text-xs">
                  {byQuadrant(q).map((o) => <li key={o.id}><Link href={`/opportunities/${o.id}`} className="hover:text-accent">{o.name}</Link></li>)}
                </ul>
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
    </div>
  );
}
