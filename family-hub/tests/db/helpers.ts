/**
 * DB test helpers. Run against the LOCAL Supabase stack only (isolated test data:
 * every user/household created here uses a random "test-" prefix and is real
 * Postgres state that `pnpm db:reset` discards).
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import type { Database } from "@/lib/supabase/database.types";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;
const secretKey = process.env.SUPABASE_SECRET_KEY!;

if (!url?.includes("127.0.0.1") && !url?.includes("localhost")) {
  throw new Error("DB tests must run against a local Supabase stack");
}

export type DB = SupabaseClient<Database>;

export const admin: DB = createClient<Database>(url, secretKey, { auth: { persistSession: false, autoRefreshToken: false } });

export async function newUser(label = "user") {
  const email = `test-${label}-${randomUUID().slice(0, 8)}@example.test`;
  const password = `pw-${randomUUID()}`;
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  const client = await signIn(email, password);
  return { id: data.user.id, email, password, client };
}

export async function signIn(email: string, password: string, headers: Record<string, string> = {}): Promise<DB> {
  const c = createClient<Database>(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false }, global: { headers } });
  const { error } = await c.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return c;
}

export async function newHousehold(label = "hh") {
  const owner = await newUser(`${label}-owner`);
  const { data: householdId, error } = await owner.client.rpc("create_household", {
    p_name: `Test ${label}`,
    p_timezone: "America/New_York",
    p_owner_name: "Owner",
  });
  if (error) throw error;
  const { data: ownerMember } = await owner.client.from("members").select("id").eq("household_id", householdId!).eq("role", "owner").single();
  return { householdId: householdId!, owner, ownerMemberId: ownerMember!.id };
}

/** Invite + accept: a real login joining a household with a role. */
export async function addLogin(owner: DB, householdId: string, role: "admin" | "adult" | "teen" | "guest", label = role) {
  const user = await newUser(label);
  const { data: inv, error } = await owner.rpc("create_invitation", { p_household_id: householdId, p_role: role });
  if (error) throw error;
  const { data: memberId, error: e2 } = await user.client.rpc("accept_invitation", { p_token: inv![0]!.token, p_display_name: label });
  if (e2) throw e2;
  return { ...user, memberId: memberId! };
}

/** Pairs a display device exactly as the server does (service role creates the auth user). */
export async function pairDevice(owner: DB, householdId: string, name = "Kitchen") {
  const { data: pairing, error } = await owner.rpc("create_device_pairing", { p_household_id: householdId, p_device_name: name });
  if (error) throw error;
  const email = `device-${randomUUID()}@devices.invalid`;
  const password = randomUUID() + randomUUID();
  const { data: u, error: e2 } = await admin.auth.admin.createUser({ email, password, email_confirm: true, app_metadata: { kind: "device" } });
  if (e2) throw e2;
  const { data: deviceId, error: e3 } = await admin.rpc("claim_device_pairing", { p_code: pairing![0]!.code, p_auth_user_id: u.user.id });
  if (e3) throw e3;
  const client = await signIn(email, password);
  return { deviceId: deviceId!, email, password, authUserId: u.user.id, client, code: pairing![0]!.code };
}
