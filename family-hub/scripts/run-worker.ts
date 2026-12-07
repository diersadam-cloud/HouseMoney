/**
 * Long-running background worker for self-hosted deployments (Docker `worker` service).
 *   pnpm worker:run            # loop forever
 *   pnpm worker:run --once     # one tick, then exit (cron-style)
 * Reminders and syncs are driven by persistent `job_schedules` rows in Postgres, so a
 * restart never loses scheduled work.
 */
import { hostname } from "node:os";
import { createAdminClient } from "@/lib/supabase/admin";
import { runTick } from "@/lib/jobs/runner";

const once = process.argv.includes("--once");
const intervalMs = Number(process.env.WORKER_INTERVAL_MS ?? 20_000);
const workerId = `${hostname()}-${process.pid}`;
let stopping = false;
for (const sig of ["SIGINT", "SIGTERM"] as const) process.on(sig, () => { stopping = true; console.log(`[worker] ${sig} received, finishing current tick`); });

async function main() {
  const admin = createAdminClient();
  console.log(`[worker] ${workerId} started${once ? " (single tick)" : `, every ${intervalMs / 1000}s`}`);
  do {
    const started = Date.now();
    try {
      const r = await runTick(admin, { workerId });
      if (r.processed || r.enqueued) {
        console.log(`[worker] enqueued=${r.enqueued} processed=${r.processed} ok=${r.succeeded} failed=${r.failed}`);
        for (const x of r.results.filter((x) => x.status !== "succeeded")) console.log(`[worker]   ${x.kind}#${x.id} ${x.status}: ${x.detail ?? ""}`);
      }
    } catch (e) {
      console.error("[worker] tick error:", (e as Error).message);
    }
    if (once) break;
    const wait = Math.max(1000, intervalMs - (Date.now() - started));
    for (let waited = 0; waited < wait && !stopping; waited += 500) await new Promise((r) => setTimeout(r, 500));
  } while (!stopping);
  console.log("[worker] stopped");
}
void main();
