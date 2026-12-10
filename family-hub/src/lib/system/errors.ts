import "server-only";
import { createHash } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";

/** Messages often contain ids and numbers; strip them so repeats of one problem share a fingerprint. */
export const normalizeMessage = (m: string) => m.replace(/[0-9a-f]{8}-[0-9a-f-]{27,}/gi, "<id>").replace(/\d+/g, "<n>").slice(0, 300);

export function fingerprint(source: string, message: string, stack?: string | null) {
  const frame = (stack ?? "").split("\n").find((l) => /^\s*at /.test(l))?.replace(/:\d+:\d+\)?$/, "") ?? "";
  return createHash("sha256").update(`${source}|${normalizeMessage(message)}|${frame.trim()}`).digest("hex").slice(0, 32);
}

/** Records an error for the admin dashboard. Never throws (logging must not break the request). */
export async function recordError(source: "server" | "client" | "worker", err: { message: string; stack?: string | null; digest?: string }, opts: { path?: string | null; householdId?: string | null; detail?: Record<string, unknown> } = {}) {
  try {
    const stack = (err.stack ?? "").split("\n").slice(0, 8).join("\n").slice(0, 2000);
    await createAdminClient().rpc("record_app_error", {
      p_source: source, p_fingerprint: fingerprint(source, err.message, err.stack), p_message: err.message.slice(0, 1000) || "Unknown error",
      p_detail: { ...(opts.detail ?? {}), ...(stack ? { stack } : {}), ...(err.digest ? { digest: err.digest } : {}) } as never,
      p_path: (opts.path ?? "").slice(0, 300) || (null as unknown as string), p_household_id: (opts.householdId ?? null) as unknown as string,
    });
  } catch { /* the database may be the thing that's down */ }
}
