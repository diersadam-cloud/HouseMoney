import "server-only";
import { z } from "zod";

const schema = z.object({
  // Either the runtime pair (offline deployment) or the NEXT_PUBLIC pair (development) must be set.
  NEXT_PUBLIC_SUPABASE_URL: z.url().optional(),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.string().min(10).optional(),
  SUPABASE_PUBLIC_URL: z.url().optional(),
  SUPABASE_INTERNAL_URL: z.url().optional(),
  SUPABASE_ANON_KEY: z.string().min(10).optional(),
  SUPABASE_SECRET_KEY: z.string().min(10),
  NEXT_PUBLIC_APP_URL: z.url().default("http://127.0.0.1:3000"),
  APP_ENV: z.enum(["local", "test", "staging", "production"]).default("local"),
  WORKER_SECRET: z.string().min(32),
  CRON_SECRET: z.string().min(16).optional(),
  TOKEN_ENCRYPTION_KEY: z.string().min(40),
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

export const isProduction = () => process.env.APP_ENV === "production";
