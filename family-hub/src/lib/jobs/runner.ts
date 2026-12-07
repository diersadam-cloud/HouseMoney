import "server-only";
import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { handlers, PermanentJobError, type JobContext } from "./handlers";

type DB = SupabaseClient<Database>;
export interface TickResult { enqueued: number; processed: number; succeeded: number; failed: number; results: { id: number; kind: string; status: string; detail?: string }[] }

/**
 * One worker tick: enqueue due schedules, claim a batch with a lease, run handlers,
 * and record success or failure (failures retry with backoff, then dead-letter).
 * Safe to run concurrently from several workers (SKIP LOCKED claims, leases).
 */
export async function runTick(admin: DB, opts: { workerId?: string; limit?: number; fetcher?: typeof fetch; now?: () => Date; deadlineMs?: number } = {}): Promise<TickResult> {
  const worker = opts.workerId ?? `worker-${randomUUID().slice(0, 8)}`;
  const ctx: JobContext = { admin, fetcher: opts.fetcher ?? fetch, now: opts.now ?? (() => new Date()) };
  const deadline = Date.now() + (opts.deadlineMs ?? 50_000);
  const { data: enqueued, error: e1 } = await admin.rpc("enqueue_due_schedules");
  if (e1) throw e1;
  const { data: jobs, error: e2 } = await admin.rpc("claim_jobs", { p_worker: worker, p_limit: opts.limit ?? 20, p_lease_seconds: 300 });
  if (e2) throw e2;
  const out: TickResult = { enqueued: enqueued ?? 0, processed: 0, succeeded: 0, failed: 0, results: [] };
  for (const job of jobs ?? []) {
    if (Date.now() > deadline) {
      // Out of time: release the lease by failing retryably without counting against the job.
      await admin.from("jobs").update({ status: "queued", locked_by: null, locked_until: null, attempts: Math.max(0, job.attempts - 1) }).eq("id", job.id).eq("locked_by", worker);
      continue;
    }
    out.processed++;
    const handler = handlers[job.kind];
    try {
      if (!handler) throw new PermanentJobError(`No handler for job kind "${job.kind}"`);
      const detail = await handler((job.payload ?? {}) as Record<string, unknown>, ctx, job);
      await admin.rpc("complete_job", { p_job_id: job.id, p_worker: worker });
      out.succeeded++;
      out.results.push({ id: job.id, kind: job.kind, status: "succeeded", detail: detail ?? undefined });
    } catch (e) {
      const permanent = e instanceof PermanentJobError;
      const { data: status } = await admin.rpc("fail_job", { p_job_id: job.id, p_worker: worker, p_error: (e as Error).message.slice(0, 2000), p_retryable: !permanent });
      out.failed++;
      out.results.push({ id: job.id, kind: job.kind, status: status ?? "failed", detail: (e as Error).message.slice(0, 300) });
    }
  }
  return out;
}
