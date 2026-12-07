import "server-only";
import { z } from "zod";

const schema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.url(),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.string().min(10),
  SUPABASE_SECRET_KEY: z.string().min(10),
  NEXT_PUBLIC_APP_URL: z.url().default("http://127.0.0.1:3000"),
  APP_ENV: z.enum(["local", "test", "staging", "production"]).default("local"),
  WORKER_SECRET: z.string().min(32),
  CRON_SECRET: z.string().min(16).optional(),
  TOKEN_ENCRYPTION_KEY: z.string().min(40),
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),
  WEATHER_PROVIDER: z.enum(["open-meteo", "none"]).default("open-meteo"),
  WEATHER_CONTACT: z.string().optional(),
});

export type Env = z.infer<typeof schema>;
let cached: Env | null = null;

/** Validated server environment. Throws with the names of missing variables (never values). */
export function env(): Env {
  if (cached) return cached;
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    const names = parsed.error.issues.map((i) => i.path.join(".")).join(", ");
    throw new Error(`Invalid or missing environment variables: ${names}. See .env.example.`);
  }
  cached = parsed.data;
  return cached;
}

export const googleConfigured = () => Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
export const isProduction = () => process.env.APP_ENV === "production";
