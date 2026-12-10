import "server-only";
import os from "node:os";
import { statfs } from "node:fs/promises";
import { createSocket } from "node:dgram";
import { Resolver } from "node:dns/promises";

/**
 * Real checks of the home server, run when the admin dashboard loads. Each result says what was
 * actually measured; anything not configured (e.g. in development) is reported as such, never as healthy.
 */
export type CheckStatus = "ok" | "warning" | "failed" | "not_configured";
export interface Check { name: string; status: CheckStatus; detail: string; ms?: number }
export interface Disk { name: string; path: string; totalBytes: number; freeBytes: number; status: CheckStatus }

const named = (raw: string | undefined) => (raw ?? "").split(",").map((s) => s.trim()).filter(Boolean).map((s) => { const i = s.indexOf("="); return i > 0 ? { name: s.slice(0, i).trim(), value: s.slice(i + 1).trim() } : { name: s, value: s }; });

export function hostInfo() {
  const mem = { total: os.totalmem(), free: os.freemem() };
  return { hostname: os.hostname(), uptimeSeconds: Math.round(os.uptime()), processUptimeSeconds: Math.round(process.uptime()), load: os.loadavg(), cpus: os.cpus().length, memoryTotal: mem.total, memoryUsed: mem.total - mem.free, node: process.version, serverTime: new Date().toISOString() };
}

/** Disk space for the mounts listed in SYSTEM_DISKS ("Data=/host-data,Backup drive=/backup-target"). */
export async function disks(): Promise<Disk[]> {
  const out: Disk[] = [];
  for (const d of named(process.env.SYSTEM_DISKS)) {
    try {
      const s = await statfs(d.value);
      const total = s.blocks * s.bsize, free = s.bavail * s.bsize;
      out.push({ name: d.name, path: d.value, totalBytes: total, freeBytes: free, status: free / total < 0.1 ? "failed" : free / total < 0.2 ? "warning" : "ok" });
    } catch {
      out.push({ name: d.name, path: d.value, totalBytes: 0, freeBytes: 0, status: "failed" });
    }
  }
  return out;
}

/** HTTP services listed in SYSTEM_CHECK_URLS ("Auth=http://auth:9999/health,..."). Any answer below 500 means it's responding. */
export async function serviceChecks(fetcher: typeof fetch = fetch): Promise<Check[]> {
  return Promise.all(named(process.env.SYSTEM_CHECK_URLS).map(async (c) => {
    const t = Date.now();
    try {
      const r = await fetcher(c.value, { signal: AbortSignal.timeout(4_000), cache: "no-store", redirect: "manual" });
      return { name: c.name, status: r.status < 500 ? "ok" : "failed", detail: `HTTP ${r.status}`, ms: Date.now() - t } satisfies Check;
    } catch (e) {
      return { name: c.name, status: "failed", detail: (e as Error).name === "TimeoutError" ? "No answer in 4 s" : "Not reachable", ms: Date.now() - t } satisfies Check;
    }
  }));
}

/** Resolves APP_HOSTNAME through the household DNS server (DNS_SERVER) and compares it with EXPECTED_LAN_IP. */
export async function dnsCheck(): Promise<Check> {
  const server = process.env.DNS_SERVER, host = process.env.APP_HOSTNAME, expected = process.env.EXPECTED_LAN_IP;
  if (!server || !host) return { name: "Local DNS", status: "not_configured", detail: "DNS_SERVER / APP_HOSTNAME not set" };
  const r = new Resolver({ timeout: 3_000, tries: 1 });
  r.setServers([server]);
  const t = Date.now();
  try {
    const addrs = await r.resolve4(host);
    const good = !expected || addrs.includes(expected);
    return { name: "Local DNS", status: good ? "ok" : "warning", detail: `${host} → ${addrs.join(", ")}${good ? "" : ` (expected ${expected})`}`, ms: Date.now() - t };
  } catch (e) {
    return { name: "Local DNS", status: "failed", detail: `${host} didn't resolve via ${server} (${(e as { code?: string }).code ?? "error"})`, ms: Date.now() - t };
  }
}

/** Minimal SNTP (RFC 4330) query. Returns the server's clock and stratum. */
export function sntpQuery(host: string, port = 123, timeoutMs = 3_000): Promise<{ serverTime: Date; stratum: number; roundTripMs: number }> {
  return new Promise((resolve, reject) => {
    const sock = createSocket("udp4");
    const pkt = Buffer.alloc(48);
    pkt[0] = 0x1b; // LI 0, version 3, mode 3 (client)
    const t0 = Date.now();
    const timer = setTimeout(() => { sock.close(); reject(new Error("timeout")); }, timeoutMs);
    sock.once("message", (msg) => {
      clearTimeout(timer); sock.close();
      if (msg.length < 48) return reject(new Error("short reply"));
      const stratum = msg[1]!;
      const secs = msg.readUInt32BE(40) - 2208988800, frac = msg.readUInt32BE(44) / 2 ** 32;
      resolve({ serverTime: new Date((secs + frac) * 1000), stratum, roundTripMs: Date.now() - t0 });
    });
    sock.once("error", (e) => { clearTimeout(timer); sock.close(); reject(e); });
    sock.send(pkt, port, host);
  });
}

export async function ntpCheck(): Promise<Check> {
  const host = process.env.NTP_SERVER;
  if (!host) return { name: "Time server", status: "not_configured", detail: "NTP_SERVER not set" };
  try {
    const r = await sntpQuery(host);
    const offset = r.serverTime.getTime() + r.roundTripMs / 2 - Date.now();
    // Stratum 0 = "kiss of death"/unsynchronised; 16 = unsynchronised.
    if (r.stratum === 0 || r.stratum >= 16) return { name: "Time server", status: "warning", detail: `${host} answers but reports it isn't synchronised (stratum ${r.stratum})`, ms: r.roundTripMs };
    return { name: "Time server", status: Math.abs(offset) > 5_000 ? "warning" : "ok", detail: `${host} stratum ${r.stratum}, ${Math.round(offset)} ms from this server's clock`, ms: r.roundTripMs };
  } catch (e) {
    return { name: "Time server", status: "failed", detail: `${host} didn't answer (${(e as Error).message})` };
  }
}
