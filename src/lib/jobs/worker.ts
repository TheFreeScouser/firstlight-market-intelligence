/**
 * Worker tick: enqueue due schedules, process jobs within a time budget,
 * then deliver pending alert emails. Invoked by:
 *  - /api/worker/tick (Vercel Cron, GitHub Actions or Supabase pg_cron), and
 *  - `npm run worker` (long-running process for unlimited execution time), and
 *  - immediately after a user starts a job (via next/server `after`).
 */
import { randomUUID } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { claimJobs, processJob, type ProcessOutcome } from "./queue";
import { enqueueDueSchedules } from "./scheduler";
import { deliverAlertEmails } from "./email";

export interface TickResult {
  workerId: string;
  schedules: Awaited<ReturnType<typeof enqueueDueSchedules>>;
  processed: { jobId: string; outcome: ProcessOutcome }[];
  emails: number;
}

export async function runWorkerTick(opts: { maxMs?: number; maxJobs?: number; skipSchedules?: boolean; preferJobId?: string } = {}): Promise<TickResult> {
  const admin = createAdminClient();
  const workerId = `worker-${randomUUID().slice(0, 8)}`;
  const started = Date.now();
  const maxMs = opts.maxMs ?? 50_000;
  // Leave headroom for the final state save.
  const deadline = started + Math.max(5_000, maxMs - 5_000);
  const schedules = opts.skipSchedules ? [] : await enqueueDueSchedules(admin);
  const processed: TickResult["processed"] = [];
  const maxJobs = opts.maxJobs ?? 5;
  let prefer = opts.preferJobId;
  while (processed.length < maxJobs && Date.now() < deadline) {
    const lease = Math.ceil(maxMs / 1000) + 60;
    // A job the user just started is claimed first; then normal FIFO order.
    let [job] = prefer ? await claimJobs(admin, workerId, 1, lease, prefer) : [];
    prefer = undefined;
    if (!job) [job] = await claimJobs(admin, workerId, 1, lease);
    if (!job) break;
    const outcome = await processJob(admin, job, workerId, deadline);
    processed.push({ jobId: job.id, outcome });
    if (outcome === "yielded") break;
  }
  const emails = await deliverAlertEmails(admin).catch(() => 0);
  return { workerId, schedules, processed, emails };
}
