"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Field, NativeSelect } from "@/components/ui/primitives";
import { useServerAction } from "@/components/common/use-action";
import { REPORT_TYPES } from "@/lib/reports/content";
import { generateReport } from "./actions";

type Opt = { id: string; name: string };
const NEEDS: Record<string, "market" | "opportunity" | "blueprint" | null> = {
  executive_briefing: null,
  weekly_briefing: null,
  industry_analysis: "market",
  competitor_landscape: "market",
  demand_supply_gap: "market",
  opportunity_assessment: "opportunity",
  commercial_validation: "opportunity",
  productisation_proposal: "blueprint",
};

export function ReportGenerator({ markets, opportunities, blueprints }: { markets: Opt[]; opportunities: Opt[]; blueprints: Opt[] }) {
  const router = useRouter();
  const [type, setType] = useState("executive_briefing");
  const [target, setTarget] = useState("");
  const { pending, run } = useServerAction();
  const need = NEEDS[type];
  const options = need === "market" ? markets : need === "opportunity" ? opportunities : need === "blueprint" ? blueprints : [];
  return (
    <div className="flex flex-col gap-3">
      <Field label="Report type">
        <NativeSelect value={type} onChange={(e) => { setType(e.target.value); setTarget(""); }}>
          {Object.entries(REPORT_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </NativeSelect>
      </Field>
      {need ? (
        <Field label={need === "market" ? "Market" : need === "opportunity" ? "Opportunity" : "Product blueprint"}>
          <NativeSelect value={target} onChange={(e) => setTarget(e.target.value)}>
            <option value="">Select…</option>
            {options.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
          </NativeSelect>
        </Field>
      ) : null}
      <p className="text-xs text-muted">Compiled from stored research records (no AI cost). Research jobs also produce an AI-written industry analysis automatically.</p>
      <Button
        variant="accent"
        disabled={pending || (need !== null && !target)}
        onClick={() =>
          run(
            () => generateReport({ type: type as never, marketId: need === "market" ? target : null, opportunityId: need === "opportunity" ? target : null, blueprintId: need === "blueprint" ? target : null }),
            "Report generated",
            (r) => { if (r.ok && r.data) router.push(`/reports/${r.data}`); },
          )
        }
      >
        {pending ? "Generating…" : "Generate report"}
      </Button>
    </div>
  );
}
