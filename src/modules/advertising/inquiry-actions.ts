"use server";
import { after } from "next/server";
import { headers } from "next/headers";
import { z } from "zod";
import { systemClient } from "@/lib/supabase/system";
import { env } from "@/lib/env";
import { log } from "@/lib/log";
import { rateLimit } from "@/lib/security/rate-limit";
import { checkFormToken, verifyTurnstile } from "@/lib/security/form-token";
import { clientIpFrom, ipKey } from "@/lib/security/request";
import { processOutbox } from "@/lib/email/outbox";
import { emailAvailable } from "@/lib/email/provider";
import type { FormState } from "@/modules/subscriptions/actions";

export const INTEREST_OPTIONS = [
  ["video_sponsorship", "Video sponsorship"],
  ["site_placement", "Website placement"],
  ["newsletter", "Newsletter sponsorship (future)"],
  ["series", "Sponsored series"],
  ["other", "Something else"],
] as const;

const optionalUrl = z
  .string()
  .trim()
  .max(500)
  .transform((v) => (v === "" ? undefined : v))
  .pipe(z.url({ protocol: /^https?$/, error: "Enter a full website address starting with https://" }).optional());

const schema = z.object({
  company: z.string().trim().min(1, "Enter your company name.").max(200),
  contact_name: z.string().trim().min(1, "Enter your name.").max(120),
  email: z.string().trim().toLowerCase().max(254).pipe(z.email("Enter a valid email address.")),
  phone: z.string().trim().max(40).regex(/^[0-9+().\s-]*$/, "Use digits and + ( ) - only.").optional(),
  website: optionalUrl,
  campaign_interests: z.array(z.enum(INTEREST_OPTIONS.map(([v]) => v) as [string, ...string[]])).max(5),
  timing: z.string().trim().max(200).optional(),
  message: z.string().trim().min(20, "Tell us a little more (at least 20 characters).").max(5000, "Keep the message under 5,000 characters."),
});

export async function submitInquiry(_prev: FormState, formData: FormData): Promise<FormState> {
  const ok: FormState = {
    status: "success",
    message: "Thanks — your inquiry was received. We'll reply to the email you provided about this inquiry only; it doesn't sign you up for anything.",
  };
  if (String(formData.get("company_url_confirm") ?? "") !== "") return ok; // honeypot
  const tc = checkFormToken(formData.get("t"), "inquiry");
  if (tc === "too_fast" || tc === "invalid") return ok;
  if (tc === "expired") return { status: "error", message: "This form expired. Refresh the page and try again." };

  const parsed = schema.safeParse({
    company: formData.get("company"),
    contact_name: formData.get("contact_name"),
    email: formData.get("email"),
    phone: formData.get("phone") ?? undefined,
    website: formData.get("website") ?? "",
    campaign_interests: formData.getAll("campaign_interests"),
    timing: formData.get("timing") ?? undefined,
    message: formData.get("message"),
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
  if (!(await rateLimit(`inq:ip:${ipKey(ip, "inquiry")}`, 4, 3600))) {
    return { status: "error", message: "Too many inquiries from this connection. Please try again later or email us directly." };
  }
  const { error } = await systemClient().rpc("system_submit_inquiry", {
    p: parsed.data,
    p_notify_email: env().INQUIRY_NOTIFICATION_EMAIL ?? "",
  });
  if (error) {
    log.error("inquiry_submit_failed", { code: error.code });
    return { status: "error", message: "Something went wrong on our side, and your inquiry wasn't saved. Please try again later." };
  }
  after(async () => {
    await systemClient().rpc("system_record_metric", { p_metric: "inquiry_submitted", p_dimension: "" });
    if (emailAvailable()) await processOutbox(5).catch(() => undefined);
  });
  return ok;
}
