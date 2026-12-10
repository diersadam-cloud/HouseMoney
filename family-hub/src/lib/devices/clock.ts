"use client";
/**
 * Tablets on an isolated network often can't sync their clocks. Each heartbeat measures the
 * difference to the server's clock; on-screen times use the corrected "server now".
 */
const KEY = "fh-clock-offset-ms";
let offsetMs: number | null = null;

export function clockOffset(): number {
  if (offsetMs === null) offsetMs = typeof window === "undefined" ? 0 : Number(localStorage.getItem(KEY) ?? 0) || 0;
  return offsetMs;
}
/** Current time according to the server (the tablet's clock plus the measured offset). */
export const serverNow = () => new Date(Date.now() + clockOffset());

/** Records a measurement: the request went out at t0, the answer came back at t1 with the server's time. */
export function recordServerTime(serverIso: string, t0: number, t1: number) {
  const server = Date.parse(serverIso);
  if (!Number.isFinite(server) || t1 - t0 > 10_000) return; // a very slow round trip isn't a good sample
  offsetMs = Math.round(server - (t0 + t1) / 2);
  localStorage.setItem(KEY, String(offsetMs));
  window.dispatchEvent(new Event("fh-clock"));
}
/** Device clock minus server clock (positive = the tablet is ahead), as shown to admins. */
export const clockSkewMs = () => -clockOffset();
