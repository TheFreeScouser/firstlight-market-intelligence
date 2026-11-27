"use client";

import { useState } from "react";
import { useServerAction } from "@/components/common/use-action";
import { Button, Input } from "@/components/ui/primitives";
import { approveJobAction, cancelJobAction, retryJobAction, runQueuedNow } from "../../markets/actions";

export function JobActions({ id, status, budget, estimate }: { id: string; status: string; budget: number; estimate: number }) {
  const { pending, run } = useServerAction();
  const [newBudget, setNewBudget] = useState(String(Math.max(budget, Math.ceil(estimate * 150) / 100)));
  return (
    <div className="flex flex-wrap items-center gap-2">
      {status === "awaiting_approval" || status === "paused" ? (
        <>
          <span className="text-xs text-muted">Budget £</span>
          <Input className="w-20" type="number" min="0.01" step="0.5" value={newBudget} onChange={(e) => setNewBudget(e.target.value)} aria-label="Job budget (£)" />
          <Button variant="accent" disabled={pending} onClick={() => run(() => approveJobAction(id, Number(newBudget)), status === "paused" ? "Resumed" : "Approved")}>
            {status === "paused" ? "Resume with budget" : "Approve & run"}
          </Button>
        </>
      ) : null}
      {status === "queued" ? <Button variant="outline" disabled={pending} onClick={() => run(() => runQueuedNow(), "Worker started")}>Run now</Button> : null}
      {["queued", "running", "awaiting_approval", "paused"].includes(status) ? (
        <Button variant="outline" disabled={pending} onClick={() => run(() => cancelJobAction(id), "Cancellation requested")}>Cancel</Button>
      ) : null}
      {["failed", "cancelled"].includes(status) ? <Button variant="outline" disabled={pending} onClick={() => run(() => retryJobAction(id), "Re-queued")}>Retry</Button> : null}
    </div>
  );
}
