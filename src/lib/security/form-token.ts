import "server-only";
import { createHmac } from "node:crypto";
import { env } from "@/lib/env";
import { safeEqual } from "./request";

/**
 * Bot-friction token: an HMAC-signed render timestamp embedded in public forms.
 * Submissions faster than MIN_FILL_MS or older than MAX_AGE_MS are rejected.
 * Combined with a honeypot field and per-IP rate limits. Not a CAPTCHA; an
 * optional Turnstile check can be added via TURNSTILE_SECRET_KEY.
 */
const MIN_FILL_MS = 2_500;
const MAX_AGE_MS = 6 * 60 * 60 * 1000;

function sign(payload: string) {
  return createHmac("sha256", env().FORM_SIGNING_SECRET).update(`form:${payload}`).digest("base64url");
}

export function issueFormToken(form: string, now = Date.now()): string {
  const payload = `${form}.${now}`;
  return `${payload}.${sign(payload)}`;
}

export type FormTokenCheck = "ok" | "invalid" | "too_fast" | "expired";

export function checkFormToken(token: unknown, form: string, now = Date.now()): FormTokenCheck {
  if (typeof token !== "string" || token.length > 200) return "invalid";
  const parts = token.split(".");
  if (parts.length !== 3) return "invalid";
  const [f, ts, sig] = parts as [string, string, string];
  if (f !== form || !/^\d{10,14}$/.test(ts)) return "invalid";
  if (!safeEqual(sig, sign(`${f}.${ts}`))) return "invalid";
  const age = now - Number(ts);
  if (age < MIN_FILL_MS) return "too_fast";
  if (age > MAX_AGE_MS) return "expired";
  return "ok";
}

export async function verifyTurnstile(token: unknown, ip: string): Promise<boolean> {
  const secret = env().TURNSTILE_SECRET_KEY;
  if (!secret) return true; // not configured
  if (typeof token !== "string" || token.length > 4096) return false;
  try {
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      body: new URLSearchParams({ secret, response: token, remoteip: ip }),
      signal: AbortSignal.timeout(5000),
    });
    const json = (await res.json()) as { success?: boolean };
    return json.success === true;
  } catch {
    return false;
  }
}
