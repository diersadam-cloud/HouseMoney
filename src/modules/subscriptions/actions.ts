"use server";
import { randomBytes } from "node:crypto";
import { after } from "next/server";
import { headers } from "next/headers";
import { z } from "zod";
import { systemClient } from "@/lib/supabase/system";
import { env } from "@/lib/env";
import { log } from "@/lib/log";
import { rateLimit } from "@/lib/security/rate-limit";
import { checkFormToken, verifyTurnstile } from "@/lib/security/form-token";
import { clientIpFrom, ipKey, sha256Hex } from "@/lib/security/request";
import { emailAvailable } from "@/lib/email/provider";
import { processOutbox } from "@/lib/email/outbox";
import { NEWSLETTER_CONSENT_TEXT, NEWSLETTER_CONSENT_VERSION, NEWSLETTER_SOURCES } from "./consent";

export type FormState = {
  status: "idle" | "success" | "error";
  message?: string;
  fieldErrors?: Record<string, string>;
};

const emailSchema = z.string().trim().toLowerCase().max(254, "Use a shorter email address.").pipe(z.email("Enter a valid email address, like name@example.com."));

const subscribeSchema = z.object({
  email: emailSchema,
  consent: z.literal("yes", { error: "Check the box to confirm you want the newsletter." }),
  source: z.enum(NEWSLETTER_SOURCES).catch("footer"),
});

const NEUTRAL_OK =
  "Almost done. If this address can receive our newsletter, a confirmation email is on its way — open the link within 48 hours to finish subscribing.";
const RATE_LIMITED = "Too many attempts. Please wait a few minutes and try again.";
const SERVER_ERROR = "Something went wrong on our side, and your request wasn't saved. Please try again later.";

function newToken() {
  const raw = randomBytes(32).toString("base64url");
  return { raw, hash: sha256Hex(raw) };
}

export async function requestNewsletter(_prev: FormState, formData: FormData): Promise<FormState> {
  if (String(formData.get("website") ?? "") !== "") return { status: "success", message: NEUTRAL_OK }; // honeypot
  const tokenCheck = checkFormToken(formData.get("t"), "newsletter");
  if (tokenCheck === "too_fast" || tokenCheck === "invalid") return { status: "success", message: NEUTRAL_OK };
  if (tokenCheck === "expired") return { status: "error", message: "This form expired. Refresh the page and try again." };

  const parsed = subscribeSchema.safeParse({
    email: formData.get("email"),
    consent: formData.get("consent"),
    source: formData.get("source"),
  });
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const i of parsed.error.issues) fieldErrors[String(i.path[0])] ??= i.message;
    return { status: "error", message: "Please fix the highlighted fields.", fieldErrors };
  }

  const h = await headers();
  const ip = clientIpFrom(h);
  if (!(await verifyTurnstile(formData.get("cf-turnstile-response"), ip))) {
    return { status: "error", message: "We couldn't verify this request. Please try again." };
  }
  const okIp = await rateLimit(`nl:ip:${ipKey(ip, "newsletter")}`, 6, 600);
  const okEmail = okIp && (await rateLimit(`nl:em:${sha256Hex(parsed.data.email).slice(0, 32)}`, 4, 3600));
  if (!okIp || !okEmail) return { status: "error", message: RATE_LIMITED };

  const confirm = newToken();
  const unsub = newToken();
  const base = env().NEXT_PUBLIC_SITE_URL;
  const { data: outcome, error } = await systemClient().rpc("system_newsletter_request", {
    p_email: parsed.data.email,
    p_consent_version: NEWSLETTER_CONSENT_VERSION,
    p_consent_text: NEWSLETTER_CONSENT_TEXT,
    p_source: parsed.data.source,
    p_confirm_token_hash: confirm.hash,
    p_unsubscribe_token_hash: unsub.hash,
    p_confirm_url: `${base}/newsletter/confirm?token=${confirm.raw}`,
    p_unsubscribe_url: `${base}/unsubscribe?token=${unsub.raw}`,
  });
  if (error) {
    log.error("newsletter_request_failed", { code: error.code });
    return { status: "error", message: SERVER_ERROR };
  }
  log.info("newsletter_request", { outcome: String(outcome) });

  if (!emailAvailable()) {
    return {
      status: "success",
      message:
        "We saved your request, but our email service isn't available right now, so no confirmation email has been sent yet. Nothing changes until you click a confirmation link.",
    };
  }
  if (outcome === "queued") after(() => processOutbox(5).catch(() => undefined));
  return { status: "success", message: NEUTRAL_OK };
}

const tokenSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/);

export type TokenResult = "confirmed" | "already_confirmed" | "expired" | "invalid" | "unsubscribed" | "already_unsubscribed" | "error";

export async function confirmSubscription(_prev: TokenResult | null, formData: FormData): Promise<TokenResult> {
  const t = tokenSchema.safeParse(formData.get("token"));
  if (!t.success) return "invalid";
  const h = await headers();
  if (!(await rateLimit(`nl:confirm:${ipKey(clientIpFrom(h), "confirm")}`, 20, 600))) return "error";
  const { data, error } = await systemClient().rpc("system_newsletter_confirm", { p_token_hash: sha256Hex(t.data) });
  if (error) {
    log.error("newsletter_confirm_failed", { code: error.code });
    return "error";
  }
  if (data === "confirmed") after(() => recordMetric("newsletter_confirmed", ""));
  return data as TokenResult;
}

export async function unsubscribeWithToken(_prev: TokenResult | null, formData: FormData): Promise<TokenResult> {
  const t = tokenSchema.safeParse(formData.get("token"));
  if (!t.success) return "invalid";
  const { data, error } = await systemClient().rpc("system_newsletter_unsubscribe_token", { p_token_hash: sha256Hex(t.data) });
  if (error) {
    log.error("newsletter_unsubscribe_failed", { code: error.code });
    return "error";
  }
  return data as TokenResult;
}

export async function unsubscribeByEmail(_prev: FormState, formData: FormData): Promise<FormState> {
  if (String(formData.get("website") ?? "") !== "") return { status: "success", message: UNSUB_OK };
  const parsed = emailSchema.safeParse(formData.get("email"));
  if (!parsed.success) return { status: "error", message: "Please fix the highlighted field.", fieldErrors: { email: parsed.error.issues[0]!.message } };
  const h = await headers();
  if (!(await rateLimit(`unsub:ip:${ipKey(clientIpFrom(h), "unsubscribe")}`, 10, 600))) return { status: "error", message: RATE_LIMITED };
  const { error } = await systemClient().rpc("system_newsletter_unsubscribe_email", { p_email: parsed.data });
  if (error) {
    log.error("newsletter_unsubscribe_email_failed", { code: error.code });
    return { status: "error", message: "Something went wrong and the request wasn't saved. Please try again, or use the link in any of our emails." };
  }
  return { status: "success", message: UNSUB_OK };
}

const UNSUB_OK =
  "Done. This address won't receive the House Money newsletter. If it was subscribed, it's now unsubscribed, and we've added it to our do-not-email list.";

async function recordMetric(metric: string, dimension: string) {
  await systemClient().rpc("system_record_metric", { p_metric: metric, p_dimension: dimension });
}
