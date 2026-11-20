import "server-only";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { headers } from "next/headers";
import { env } from "@/lib/env";

/** Best-effort client IP from the platform proxy. Never stored raw. */
export function clientIpFrom(h: Headers): string {
  const fwd = h.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0]!.trim();
  return h.get("x-real-ip") ?? "unknown";
}

/** Keyed hash of the client IP, scoped to a purpose; used only for rate-limit buckets. */
export function ipKey(ip: string, purpose: string): string {
  return createHmac("sha256", env().FORM_SIGNING_SECRET).update(`${purpose}:${ip}`).digest("hex").slice(0, 32);
}

export async function requestIpKey(purpose: string): Promise<string> {
  const h = await headers();
  return ipKey(clientIpFrom(h), purpose);
}

export function sha256Hex(input: string): string {
  return createHash("sha256").update(input, "utf8").digest("hex");
}

export function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

/** Origin check for cookie-authenticated or state-changing route handlers. */
export function isSameOrigin(req: Request): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return false;
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  try {
    const o = new URL(origin);
    if (host && o.host === host) return true;
    return o.origin === new URL(env().NEXT_PUBLIC_SITE_URL).origin;
  } catch {
    return false;
  }
}

const BOT_UA = /bot|crawl|spider|slurp|facebookexternalhit|preview|headless|lighthouse|pingdom|monitor|curl|wget|python|httpclient|axios|go-http/i;
export function looksAutomated(userAgent: string | null): boolean {
  return !userAgent || BOT_UA.test(userAgent);
}
