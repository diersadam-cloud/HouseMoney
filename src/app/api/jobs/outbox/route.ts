import { NextResponse } from "next/server";
import { env } from "@/lib/env";
import { safeEqual } from "@/lib/security/request";
import { processOutbox } from "@/lib/email/outbox";
import { systemClient } from "@/lib/supabase/system";
import { log } from "@/lib/log";

/**
 * Authenticated worker endpoint: processes due email outbox jobs and runs the
 * retention sweep. Invoke every minute (see OPERATIONS.md):
 *   POST /api/jobs/outbox   Authorization: Bearer $WORKER_SECRET
 *   GET  /api/jobs/outbox   Authorization: Bearer $CRON_SECRET   (Vercel Cron)
 */
function authorized(req: Request) {
  const header = req.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  const e = env();
  return Boolean(token) && ((e.WORKER_SECRET && safeEqual(token, e.WORKER_SECRET)) || (e.CRON_SECRET && safeEqual(token, e.CRON_SECRET)));
}

async function run(req: Request) {
  if (!authorized(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const started = Date.now();
  try {
    const summary = await processOutbox(25);
    const { data: retention } = await systemClient().rpc("system_retention_sweep");
    log.info("worker_run", { processed: summary.processed, sent: summary.sent, failed: summary.failed, cancelled: summary.cancelled, durationMs: Date.now() - started });
    return NextResponse.json({ ok: true, outbox: summary, retention }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    log.error("worker_run_failed", { durationMs: Date.now() - started });
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}

export const POST = run;
export const GET = run;
