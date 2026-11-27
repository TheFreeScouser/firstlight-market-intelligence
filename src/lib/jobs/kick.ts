import "server-only";
import { after } from "next/server";
import { runWorkerTick } from "./worker";

/**
 * Start processing queued jobs right after the response is sent, so research
 * begins immediately without waiting for the scheduled tick. Long jobs yield
 * at the time limit and are resumed by the next tick or the worker process.
 */
export function kickWorker() {
  after(async () => {
    try {
      await runWorkerTick({ maxMs: 55_000, maxJobs: 1, skipSchedules: true });
    } catch (err) {
      console.error("[worker] inline tick failed", err instanceof Error ? err.message : err);
    }
  });
}
