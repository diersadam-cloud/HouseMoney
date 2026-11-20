import "server-only";
import { randomUUID } from "node:crypto";
import { systemClient } from "@/lib/supabase/system";
import { env } from "@/lib/env";
import { log } from "@/lib/log";
import { EmailSendError, emailAvailable, emailProvider } from "./provider";
import { inquiryNotificationEmail, newsletterConfirmationEmail, staffInviteEmail } from "./templates";

export type OutboxRunSummary = { processed: number; sent: number; failed: number; cancelled: number; retrying: number; skipped?: string };

function render(kind: string, payload: Record<string, unknown>) {
  const str = (k: string) => {
    const v = payload[k];
    if (typeof v !== "string" || !/^https?:\/\//.test(v)) throw new EmailSendError(`payload_missing_${k}`, false);
    return v;
  };
  switch (kind) {
    case "newsletter_confirmation":
      return newsletterConfirmationEmail({ confirmUrl: str("confirm_url"), unsubscribeUrl: str("unsubscribe_url") });
    case "staff_invite":
      return staffInviteEmail({ actionUrl: str("action_url"), kind: "invite" });
    case "staff_recovery":
      return staffInviteEmail({ actionUrl: str("action_url"), kind: "recovery" });
    case "inquiry_notification":
      return inquiryNotificationEmail({ dashboardUrl: `${env().NEXT_PUBLIC_SITE_URL}/admin/inquiries` });
    default:
      throw new EmailSendError(`unknown_kind_${kind}`, false);
  }
}

/**
 * Process due outbox jobs. Safe to run concurrently on several instances
 * (rows are claimed with FOR UPDATE SKIP LOCKED). Each job is re-validated
 * against current consent/suppression/version immediately before sending, and
 * the provider receives an idempotency key so a retried send is not duplicated.
 */
export async function processOutbox(limit = 20): Promise<OutboxRunSummary> {
  const summary: OutboxRunSummary = { processed: 0, sent: 0, failed: 0, cancelled: 0, retrying: 0 };
  if (!emailAvailable()) {
    // Leave jobs queued (attempts are not consumed) until email is configured.
    return { ...summary, skipped: "email_unavailable" };
  }
  const db = systemClient();
  const worker = `w_${randomUUID().slice(0, 8)}`;
  const { data: jobs, error } = await db.rpc("system_outbox_claim", { p_worker: worker, p_limit: limit });
  if (error) {
    log.error("outbox_claim_failed", { code: error.code });
    throw new Error("outbox claim failed");
  }
  const e = env();
  for (const job of jobs ?? []) {
    summary.processed++;
    const { data: check } = await db.rpc("system_outbox_precheck", { p_id: job.id });
    if (check !== "ok") {
      summary.cancelled++;
      log.info("outbox_cancelled", { jobId: job.id, reason: String(check), kind: job.kind });
      continue;
    }
    try {
      const msg = render(job.kind, (job.payload ?? {}) as Record<string, unknown>);
      const res = await emailProvider().send({
        to: job.to_email,
        from: e.EMAIL_FROM ?? "House Money <dev@localhost>",
        replyTo: e.EMAIL_REPLY_TO,
        subject: msg.subject,
        html: msg.html,
        text: msg.text,
        headers: msg.headers,
        idempotencyKey: job.idempotency_key,
      });
      await db.rpc("system_outbox_mark_sent", { p_id: job.id, p_provider: emailProvider().name, p_message_id: res.id });
      summary.sent++;
      log.info("outbox_sent", { jobId: job.id, kind: job.kind, provider: emailProvider().name });
    } catch (err) {
      const retryable = err instanceof EmailSendError ? err.retryable : true;
      const message = err instanceof Error ? err.message.slice(0, 200) : "unknown";
      const { data: outcome } = await db.rpc("system_outbox_mark_failed", {
        p_id: job.id,
        p_error: message,
        p_retryable: retryable,
      });
      if (outcome === "failed") summary.failed++;
      else summary.retrying++;
      log.warn("outbox_send_error", { jobId: job.id, kind: job.kind, outcome: String(outcome), attempt: job.attempts });
    }
  }
  return summary;
}
