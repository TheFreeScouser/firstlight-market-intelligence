"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, NativeSelect } from "@/components/ui/primitives";
import { useServerAction } from "@/components/common/use-action";
import { rerunMarket } from "../actions";

export function RerunControls({ marketId }: { marketId: string }) {
  const router = useRouter();
  const [depth, setDepth] = useState<"quick" | "standard" | "deep">("standard");
  const [kind, setKind] = useState<"market_research" | "competitor_refresh" | "monitor">("market_research");
  const { pending, run } = useServerAction();
  return (
    <div className="flex flex-wrap items-center gap-2">
      <NativeSelect className="w-auto" value={kind} onChange={(e) => setKind(e.target.value as typeof kind)} aria-label="Job type">
        <option value="market_research">Full research</option>
        <option value="competitor_refresh">Refresh competitors</option>
        <option value="monitor">Monitor signals</option>
      </NativeSelect>
      <NativeSelect className="w-auto" value={depth} onChange={(e) => setDepth(e.target.value as typeof depth)} aria-label="Depth">
        <option value="quick">Quick Scan</option>
        <option value="standard">Standard</option>
        <option value="deep">Deep</option>
      </NativeSelect>
      <Button variant="accent" disabled={pending} onClick={() => run(() => rerunMarket(marketId, depth, kind), "Job queued", (r) => { if (r.ok && r.data) router.push(`/jobs/${r.data}`); })}>
        Run
      </Button>
    </div>
  );
}
