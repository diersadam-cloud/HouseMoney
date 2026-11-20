/**
 * Helpers for database-level security tests. These run against the REAL local
 * Supabase stack (PostgREST + GoTrue + Postgres + Storage) — no mocks.
 */
import { randomBytes, randomUUID, createHash } from "node:crypto";
import { readFileSync, existsSync } from "node:fs";
import pg from "pg";
import * as OTPAuth from "otpauth";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";

function loadEnv() {
  if (!existsSync(".env.local")) return;
  for (const line of readFileSync(".env.local", "utf8").split("\n")) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && process.env[m[1]!] === undefined) process.env[m[1]!] = m[2];
  }
}
loadEnv();

export const URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
export const ANON = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;
export const SECRET = process.env.SUPABASE_SECRET_KEY!;
export type DB = SupabaseClient<Database>;

const opts = { auth: { persistSession: false, autoRefreshToken: false } };
export const anon = (): DB => createClient<Database>(URL, ANON, opts);
export const service = (): DB => createClient<Database>(URL, SECRET, opts);
export const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres", max: 3 });

export const sha = (s: string) => createHash("sha256").update(s).digest("hex");
export const token = () => randomBytes(32).toString("base64url");
export const uniq = () => randomUUID().slice(0, 8);

export type TestUser = { id: string; email: string; password: string; client: DB; secret?: string };

export async function createUser(prefix: string): Promise<{ id: string; email: string; password: string }> {
  const email = `${prefix}-${uniq()}@test.example`;
  const password = `Pw-${randomBytes(9).toString("base64url")}-9a`;
  const { data, error } = await service().auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  return { id: data.user.id, email, password };
}

export async function addStaff(
  u: { id: string; email: string },
  role: "owner" | "editor" | "reviewer",
  caps: { publish?: boolean; review?: boolean } = {},
) {
  await pool.query(
    `insert into public.staff_members (user_id, email, display_name, role, can_publish, can_review, review_qualification, review_qualification_verified_at)
     values ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [u.id, u.email, `Test ${role}`, role, Boolean(caps.publish), Boolean(caps.review), caps.review ? "Test qualification (automated test)" : null, caps.review ? new Date() : null],
  );
}

/** Sign in with password only (aal1). */
export async function signIn(u: { email: string; password: string }): Promise<DB> {
  const c = createClient<Database>(URL, ANON, opts);
  const { error } = await c.auth.signInWithPassword({ email: u.email, password: u.password });
  if (error) throw error;
  return c;
}

export function totpCode(secret: string) {
  return new OTPAuth.TOTP({ secret: OTPAuth.Secret.fromBase32(secret), digits: 6, period: 30 }).generate();
}

/** Sign in and complete TOTP enrollment → aal2 session. */
export async function signInMfa(u: { email: string; password: string }): Promise<{ client: DB; secret: string }> {
  const c = await signIn(u);
  const { data, error } = await c.auth.mfa.enroll({ factorType: "totp" });
  if (error) throw error;
  const v = await c.auth.mfa.challengeAndVerify({ factorId: data.id, code: totpCode(data.totp.secret) });
  if (v.error) throw v.error;
  return { client: c, secret: data.totp.secret };
}

export async function staffUser(role: "owner" | "editor" | "reviewer", caps: { publish?: boolean; review?: boolean } = {}): Promise<TestUser> {
  const u = await createUser(role);
  await addStaff(u, role, caps);
  const { client, secret } = await signInMfa(u);
  return { ...u, client, secret };
}

export const articleFields = (title = "Test article") => ({
  title,
  summary: "Summary for an automated test.",
  body_markdown: "## Heading\n\nBody text.",
  topic: "payments",
  author_name: "Automated Test",
  related_tool: null,
  related_slugs: [],
});
