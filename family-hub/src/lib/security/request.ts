import "server-only";
import { headers } from "next/headers";

/** Best-effort client IP for rate limiting (trusts the first proxy hop). */
export async function clientIp(): Promise<string> {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "local";
}

/**
 * CSRF guard for cookie-authenticated POST routes: the Origin header (when present)
 * must match the Host the request was sent to. Compares hosts rather than
 * request.nextUrl.origin, which can differ behind proxies or dev host binding.
 */
export function sameOrigin(req: Request): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return req.headers.get("sec-fetch-site") !== "cross-site";
  try {
    const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}
