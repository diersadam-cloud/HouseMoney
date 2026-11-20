import "server-only";
import { systemClient } from "@/lib/supabase/system";
import { log } from "@/lib/log";

/**
 * Fixed-window rate limit stored in PostgreSQL, so limits hold across every
 * application instance. Fails CLOSED for form submissions (returns false) if
 * the database is unreachable, because the submission would fail anyway.
 */
export async function rateLimit(bucket: string, limit: number, windowSeconds: number): Promise<boolean> {
  const { data, error } = await systemClient().rpc("system_rate_limit", {
    p_bucket: bucket,
    p_limit: limit,
    p_window_seconds: windowSeconds,
  });
  if (error) {
    log.error("rate_limit_error", { code: error.code });
    return false;
  }
  return data === true;
}
