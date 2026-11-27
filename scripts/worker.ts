/**
 * Long-running research worker. Use when jobs need more time than a
 * serverless function allows, or as the primary scheduler on a VM/container:
 *
 *   npm run worker            # loop forever (Ctrl+C to stop)
 *   npm run worker -- --once  # single tick (e.g. from system cron)
 */
import { config } from "dotenv";
config({ path: ".env.local" });
config();
import { runWorkerTick } from "../src/lib/jobs/worker";

const once = process.argv.includes("--once");
let stopping = false;
process.on("SIGINT", () => { stopping = true; console.log("Stopping after current tick…"); });
process.on("SIGTERM", () => { stopping = true; });

async function main() {
  do {
    const started = Date.now();
    try {
      const r = await runWorkerTick({ maxMs: 10 * 60_000, maxJobs: 10 });
      if (r.processed.length || r.schedules.length) {
        console.log(new Date().toISOString(), JSON.stringify({ processed: r.processed, schedules: r.schedules.length, emails: r.emails }));
      }
    } catch (err) {
      console.error(new Date().toISOString(), "tick failed:", err instanceof Error ? err.message : err);
    }
    if (once || stopping) break;
    const wait = Math.max(5_000, 30_000 - (Date.now() - started));
    await new Promise((r) => setTimeout(r, wait));
  } while (!stopping);
}

main().then(() => process.exit(0));
