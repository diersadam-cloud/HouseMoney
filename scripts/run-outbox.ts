/**
 * Outbox worker for standard Node deployments (or local dev). Calls the
 * authenticated job endpoint on a fixed interval.
 *   pnpm worker:outbox            # every 60 seconds
 *   pnpm worker:outbox --once     # single run (e.g. from cron)
 */
import { arg, need } from "./lib/clients";

const url = `${need("NEXT_PUBLIC_SITE_URL").replace(/\/$/, "")}/api/jobs/outbox`;
const secret = need("WORKER_SECRET");
const interval = Number(arg("interval") ?? 60) * 1000;

async function tick() {
  try {
    const res = await fetch(url, { method: "POST", headers: { authorization: `Bearer ${secret}` }, signal: AbortSignal.timeout(55_000) });
    const body = await res.text();
    console.log(new Date().toISOString(), res.status, body.slice(0, 300));
    return res.ok;
  } catch (e) {
    console.error(new Date().toISOString(), "worker request failed:", (e as Error).message);
    return false;
  }
}

if (arg("once")) process.exit((await tick()) ? 0 : 1);
await tick();
setInterval(tick, interval);
