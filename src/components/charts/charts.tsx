"use client";

import { useRouter } from "next/navigation";
import {
  Bar, BarChart, CartesianGrid, Cell, LabelList, Legend, Line, LineChart, ReferenceArea, ReferenceLine, ResponsiveContainer,
  Scatter, ScatterChart, Tooltip, XAxis, YAxis, ZAxis,
} from "recharts";

const AXIS = { fontSize: 11, fill: "var(--muted)" };
export const SERIES = ["var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)", "var(--chart-5)", "var(--chart-6)"];

function TooltipBox({ children }: { children: React.ReactNode }) {
  return <div className="max-w-72 rounded-md border border-border bg-surface px-3 py-2 text-xs shadow-md">{children}</div>;
}

export interface PointDatum {
  id: string;
  name: string;
  x: number;
  y: number;
  z: number;
  group: string;
  meta?: string;
}

/** Demand (y) versus lack of competent supply (x). Click opens the opportunity. */
export function DemandSupplyScatter({ points }: { points: PointDatum[] }) {
  const router = useRouter();
  if (points.length === 0) return <p className="py-10 text-center text-xs text-muted">No opportunities with both demand and supply-gap scores yet.</p>;
  return (
    <ResponsiveContainer width="100%" height={280}>
      <ScatterChart margin={{ top: 10, right: 16, bottom: 24, left: 0 }}>
        <CartesianGrid stroke="var(--chart-grid)" />
        <ReferenceArea x1={5} x2={10} y1={5} y2={10} fill="var(--accent)" fillOpacity={0.06} />
        <XAxis type="number" dataKey="x" domain={[0, 10]} tick={AXIS} label={{ value: "Supply gap (lack of competent suppliers) →", position: "insideBottom", offset: -12, ...AXIS }} />
        <YAxis type="number" dataKey="y" domain={[0, 10]} tick={AXIS} width={30} label={{ value: "Demand →", angle: -90, position: "insideLeft", ...AXIS }} />
        <ZAxis type="number" dataKey="z" range={[60, 400]} />
        <Tooltip
          cursor={{ strokeDasharray: "3 3" }}
          content={({ payload }) => {
            const p = payload?.[0]?.payload as PointDatum | undefined;
            return p ? <TooltipBox><div className="font-medium">{p.name}</div><div className="text-muted">Demand {p.y} · Supply gap {p.x}{p.meta ? ` · ${p.meta}` : ""}</div><div className="mt-1 text-[10px] text-muted">AI estimates — click for evidence</div></TooltipBox> : null;
          }}
        />
        <Scatter data={points} onClick={(d) => router.push(`/opportunities/${(d as unknown as PointDatum).id}`)} className="cursor-pointer">
          {points.map((p) => <Cell key={p.id} fill="var(--chart-1)" fillOpacity={0.75} stroke="var(--chart-1)" />)}
        </Scatter>
      </ScatterChart>
    </ResponsiveContainer>
  );
}

export function FunnelBars({ data }: { data: { stage: string; count: number }[] }) {
  return (
    <ResponsiveContainer width="100%" height={Math.max(180, data.length * 28)}>
      <BarChart data={data} layout="vertical" margin={{ top: 0, right: 30, bottom: 0, left: 0 }}>
        <XAxis type="number" hide allowDecimals={false} />
        <YAxis type="category" dataKey="stage" tick={AXIS} width={130} />
        <Tooltip content={({ payload }) => (payload?.[0] ? <TooltipBox>{String(payload[0].payload.stage)}: {String(payload[0].value)}</TooltipBox> : null)} />
        <Bar dataKey="count" fill="var(--chart-1)" radius={[0, 3, 3, 0]}>
          <LabelList dataKey="count" position="right" style={{ fontSize: 11, fill: "var(--muted)" }} />
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

export interface MatrixPoint extends PointDatum {
  colour: string;
}

/** Hormozi-style Easy vs Money matrix. x = money potential, y = ease of execution. */
export function EasyMoneyMatrix({ points, legend }: { points: MatrixPoint[]; legend: { label: string; colour: string }[] }) {
  const router = useRouter();
  return (
    <div className="relative">
      <ResponsiveContainer width="100%" height={520}>
        <ScatterChart margin={{ top: 20, right: 20, bottom: 36, left: 10 }}>
          <ReferenceArea x1={5} x2={10} y1={5} y2={10} fill="var(--positive)" fillOpacity={0.07} label={{ value: "Easy, High Money", position: "insideTopRight", fill: "var(--positive)", fontSize: 12, fontWeight: 600 }} />
          <ReferenceArea x1={5} x2={10} y1={0} y2={5} fill="var(--info)" fillOpacity={0.05} label={{ value: "Hard, High Money", position: "insideBottomRight", fill: "var(--info)", fontSize: 12, fontWeight: 600 }} />
          <ReferenceArea x1={0} x2={5} y1={5} y2={10} fill="var(--warning)" fillOpacity={0.05} label={{ value: "Easy, Low Money", position: "insideTopLeft", fill: "var(--warning)", fontSize: 12, fontWeight: 600 }} />
          <ReferenceArea x1={0} x2={5} y1={0} y2={5} fill="var(--negative)" fillOpacity={0.05} label={{ value: "Hard, Low Money", position: "insideBottomLeft", fill: "var(--negative)", fontSize: 12, fontWeight: 600 }} />
          <ReferenceLine x={5} stroke="var(--border-strong)" />
          <ReferenceLine y={5} stroke="var(--border-strong)" />
          <XAxis type="number" dataKey="x" domain={[0, 10]} ticks={[0, 2, 4, 6, 8, 10]} tick={AXIS} label={{ value: "Money-making potential: low → high (estimate)", position: "insideBottom", offset: -20, ...AXIS }} />
          <YAxis type="number" dataKey="y" domain={[0, 10]} ticks={[0, 2, 4, 6, 8, 10]} tick={AXIS} width={34} label={{ value: "Ease of execution: hard → easy (estimate)", angle: -90, position: "insideLeft", offset: 4, ...AXIS }} />
          <ZAxis type="number" dataKey="z" range={[80, 1400]} />
          <Tooltip
            cursor={{ strokeDasharray: "3 3" }}
            content={({ payload }) => {
              const p = payload?.[0]?.payload as MatrixPoint | undefined;
              return p ? (
                <TooltipBox>
                  <div className="font-medium">{p.name}</div>
                  <div className="text-muted">Money {p.x} · Ease {p.y}</div>
                  {p.meta ? <div className="text-muted">{p.meta}</div> : null}
                  <div className="mt-1 text-[10px] text-muted">Position is an estimate, not a proven fact. Click to open.</div>
                </TooltipBox>
              ) : null;
            }}
          />
          <Scatter data={points} onClick={(d) => router.push(`/opportunities/${(d as unknown as MatrixPoint).id}`)} className="cursor-pointer">
            {points.map((p) => <Cell key={p.id} fill={p.colour} fillOpacity={0.7} stroke={p.colour} />)}
          </Scatter>
        </ScatterChart>
      </ResponsiveContainer>
      <div className="mt-2 flex flex-wrap gap-3 px-2 text-xs">
        {legend.map((l) => (
          <span key={l.label} className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-full" style={{ background: l.colour }} />{l.label}</span>
        ))}
      </div>
    </div>
  );
}

export function SpendChart({ data }: { data: { day: string; gbp: number }[] }) {
  return (
    <ResponsiveContainer width="100%" height={180}>
      <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
        <CartesianGrid stroke="var(--chart-grid)" vertical={false} />
        <XAxis dataKey="day" tick={AXIS} />
        <YAxis tick={AXIS} width={44} tickFormatter={(v) => `£${v}`} />
        <Tooltip content={({ payload }) => (payload?.[0] ? <TooltipBox>{String(payload[0].payload.day)}: £{Number(payload[0].value).toFixed(3)}</TooltipBox> : null)} />
        <Bar dataKey="gbp" fill="var(--chart-1)" radius={[3, 3, 0, 0]} />
      </BarChart>
    </ResponsiveContainer>
  );
}

export function CashflowChart({ data }: { data: { month: number; conservative: number; expected: number; optimistic: number }[] }) {
  return (
    <ResponsiveContainer width="100%" height={260}>
      <LineChart data={data} margin={{ top: 8, right: 12, bottom: 16, left: 0 }}>
        <CartesianGrid stroke="var(--chart-grid)" />
        <XAxis dataKey="month" tick={AXIS} label={{ value: "Month", position: "insideBottom", offset: -8, ...AXIS }} />
        <YAxis tick={AXIS} width={60} tickFormatter={(v) => `£${Math.round(v / 1000)}k`} />
        <ReferenceLine y={0} stroke="var(--border-strong)" />
        <Tooltip content={({ payload, label }) => (payload?.length ? <TooltipBox><div className="font-medium">Month {label}</div>{payload.map((p) => <div key={String(p.dataKey)}>{String(p.dataKey)}: £{Math.round(Number(p.value)).toLocaleString("en-GB")}</div>)}</TooltipBox> : null)} />
        <Legend wrapperStyle={{ fontSize: 11 }} />
        <Line type="monotone" dataKey="conservative" stroke="var(--chart-5)" dot={false} strokeWidth={2} />
        <Line type="monotone" dataKey="expected" stroke="var(--chart-1)" dot={false} strokeWidth={2} />
        <Line type="monotone" dataKey="optimistic" stroke="var(--chart-3)" dot={false} strokeWidth={2} />
      </LineChart>
    </ResponsiveContainer>
  );
}

export function CompareBars({ data }: { data: { metric: string; current: number; target: number }[] }) {
  return (
    <ResponsiveContainer width="100%" height={240}>
      <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
        <CartesianGrid stroke="var(--chart-grid)" vertical={false} />
        <XAxis dataKey="metric" tick={AXIS} />
        <YAxis tick={AXIS} width={60} tickFormatter={(v) => `£${Math.round(v / 1000)}k`} />
        <Tooltip content={({ payload, label }) => (payload?.length ? <TooltipBox><div className="font-medium">{label}</div>{payload.map((p) => <div key={String(p.dataKey)}>{String(p.dataKey)}: £{Math.round(Number(p.value)).toLocaleString("en-GB")}</div>)}</TooltipBox> : null)} />
        <Legend wrapperStyle={{ fontSize: 11 }} />
        <Bar dataKey="current" name="Current model" fill="var(--chart-6)" radius={[3, 3, 0, 0]} />
        <Bar dataKey="target" name="Target model" fill="var(--chart-1)" radius={[3, 3, 0, 0]} />
      </BarChart>
    </ResponsiveContainer>
  );
}
