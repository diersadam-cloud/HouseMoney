/**
 * Structured, privacy-safe logging. Only allowlisted metadata keys are emitted;
 * anything else is dropped so financial inputs, emails, tokens, and form bodies
 * cannot leak into logs by accident.
 */
const ALLOWED_KEYS = new Set([
  "code", "status", "route", "kind", "jobId", "attempt", "outcome", "reason", "durationMs", "count",
  "metric", "provider", "env", "digest", "action", "target", "processed", "sent", "failed", "cancelled",
]);

type Meta = Record<string, string | number | boolean | null | undefined>;

function emit(level: "info" | "warn" | "error", event: string, meta: Meta = {}) {
  const safe: Meta = {};
  for (const [k, v] of Object.entries(meta)) {
    if (ALLOWED_KEYS.has(k)) safe[k] = typeof v === "string" ? v.slice(0, 200) : v;
  }
  const line = JSON.stringify({ level, event, time: new Date().toISOString(), ...safe });
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);
  if (level === "error") void notifyMonitoring(event, safe);
}

async function notifyMonitoring(event: string, meta: Meta) {
  const url = process.env.MONITORING_WEBHOOK_URL;
  if (!url || typeof window !== "undefined") return;
  try {
    await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ event, ...meta, env: process.env.APP_ENV ?? "local" }),
      signal: AbortSignal.timeout(3000),
    });
  } catch {
    /* monitoring is best-effort */
  }
}

export const log = {
  info: (event: string, meta?: Meta) => emit("info", event, meta),
  warn: (event: string, meta?: Meta) => emit("warn", event, meta),
  error: (event: string, meta?: Meta) => emit("error", event, meta),
  allowedKeys: ALLOWED_KEYS,
};
