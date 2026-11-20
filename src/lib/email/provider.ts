import "server-only";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { Resend } from "resend";
import { env } from "@/lib/env";

export type OutgoingEmail = {
  to: string;
  from: string;
  replyTo?: string;
  subject: string;
  html: string;
  text: string;
  headers?: Record<string, string>;
  idempotencyKey: string;
};

export class EmailSendError extends Error {
  constructor(message: string, readonly retryable: boolean) {
    super(message);
  }
}

export interface EmailProvider {
  readonly name: string;
  readonly available: boolean;
  send(email: OutgoingEmail): Promise<{ id: string }>;
}

/** Development sink: writes each message as JSON to MAIL_SINK_DIR. Never delivers. */
class SinkProvider implements EmailProvider {
  readonly name = "sink";
  readonly available = true;
  async send(email: OutgoingEmail) {
    if (process.env.MAIL_SINK_FAIL === "always") throw new EmailSendError("sink configured to fail", true);
    const dir = path.resolve(env().MAIL_SINK_DIR);
    await mkdir(dir, { recursive: true });
    const id = `sink_${Date.now()}_${randomUUID().slice(0, 8)}`;
    await writeFile(path.join(dir, `${id}.json`), JSON.stringify({ id, ...email, sentAt: new Date().toISOString() }, null, 2));
    return { id };
  }
}

class ResendProvider implements EmailProvider {
  readonly name = "resend";
  readonly available: boolean;
  private client: Resend | null;
  constructor(apiKey: string | undefined) {
    this.available = Boolean(apiKey);
    this.client = apiKey ? new Resend(apiKey) : null;
  }
  async send(email: OutgoingEmail) {
    if (!this.client) throw new EmailSendError("resend_not_configured", false);
    const { data, error } = await this.client.emails.send(
      {
        from: email.from,
        to: [email.to],
        replyTo: email.replyTo,
        subject: email.subject,
        html: email.html,
        text: email.text,
        headers: email.headers,
      },
      { idempotencyKey: email.idempotencyKey },
    );
    if (error || !data) {
      const name = (error as { name?: string } | null)?.name ?? "unknown_error";
      const retryable = !["validation_error", "invalid_from_address", "invalid_api_key", "restricted_api_key", "missing_required_field"].includes(name);
      throw new EmailSendError(`resend:${name}`, retryable);
    }
    return { id: data.id };
  }
}

class DisabledProvider implements EmailProvider {
  readonly name = "disabled";
  readonly available = false;
  async send(): Promise<{ id: string }> {
    throw new EmailSendError("email_disabled", false);
  }
}

let provider: EmailProvider | null = null;
export function emailProvider(): EmailProvider {
  if (provider) return provider;
  const e = env();
  if (e.EMAIL_PROVIDER === "resend") provider = new ResendProvider(e.RESEND_API_KEY);
  else if (e.EMAIL_PROVIDER === "sink") provider = new SinkProvider();
  else provider = new DisabledProvider();
  return provider;
}

/** True when the configured provider can actually attempt delivery. */
export function emailAvailable(): boolean {
  const e = env();
  return emailProvider().available && (e.EMAIL_PROVIDER === "sink" || Boolean(e.EMAIL_FROM));
}
