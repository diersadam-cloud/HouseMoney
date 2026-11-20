import "server-only";
import { z } from "zod";

/**
 * Server environment, validated once per process. Secrets never reach the
 * browser: only NEXT_PUBLIC_* values are exposed by Next.js.
 */
const schema = z.object({
  APP_ENV: z.enum(["local", "staging", "production"]).default("local"),
  NEXT_PUBLIC_SITE_URL: z.url().default("http://127.0.0.1:3000"),
  NEXT_PUBLIC_SUPABASE_URL: z.url(),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.string().min(20),
  SUPABASE_SECRET_KEY: z.string().min(20),
  EMAIL_PROVIDER: z.enum(["sink", "resend", "disabled"]).default("sink"),
  RESEND_API_KEY: z.string().optional(),
  EMAIL_FROM: z.string().optional(),
  EMAIL_REPLY_TO: z.string().optional(),
  MAIL_SINK_DIR: z.string().default(".mail-sink"),
  WORKER_SECRET: z.string().min(32).optional(),
  CRON_SECRET: z.string().min(16).optional(),
  FORM_SIGNING_SECRET: z.string().min(32),
  INQUIRY_NOTIFICATION_EMAIL: z.email().optional(),
  TURNSTILE_SECRET_KEY: z.string().optional(),
  NEXT_PUBLIC_TURNSTILE_SITE_KEY: z.string().optional(),
  MONITORING_WEBHOOK_URL: z.url().optional(),
});

export type ServerEnv = z.infer<typeof schema>;

let cached: ServerEnv | null = null;

export function env(): ServerEnv {
  if (cached) return cached;
  const parsed = schema.safeParse(
    Object.fromEntries(Object.entries(process.env).map(([k, v]) => [k, v === "" ? undefined : v])),
  );
  if (!parsed.success) {
    const fields = parsed.error.issues.map((i) => i.path.join(".")).join(", ");
    throw new Error(`Invalid server environment configuration: ${fields}. See .env.example.`);
  }
  if (parsed.data.APP_ENV === "production" && parsed.data.EMAIL_PROVIDER === "sink") {
    throw new Error("EMAIL_PROVIDER=sink is not allowed in production. Use resend or disabled.");
  }
  cached = parsed.data;
  return cached;
}

export const isProduction = () => env().APP_ENV === "production";
