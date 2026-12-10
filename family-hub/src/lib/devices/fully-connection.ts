import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { decryptSecret, encryptSecret } from "@/lib/security/crypto";
import { callFully, FullyRemoteError, pickDeviceInfo, type FullyAuth, type FullyCommand } from "./fully-remote";

type DB = SupabaseClient<Database>;
const aad = (deviceId: string) => `fully:${deviceId}`;

export async function storeFullyRemote(admin: DB, householdId: string, deviceId: string, baseUrl: string, auth: FullyAuth) {
  const { error } = await admin.from("device_remote_admin").upsert({
    device_id: deviceId, household_id: householdId, base_url: baseUrl, auth_kind: auth.kind, ciphertext: encryptSecret(auth.secret, aad(deviceId)),
    last_status: null, last_error: null,
  });
  if (error) throw new Error(error.message);
}

/** Runs one Remote Admin command for a configured tablet and records the real outcome. */
export async function runFullyRemote(admin: DB, deviceId: string, cmd: FullyCommand, fetcher: typeof fetch = fetch) {
  const { data: row } = await admin.from("device_remote_admin").select("device_id,base_url,auth_kind,ciphertext").eq("device_id", deviceId).maybeSingle();
  if (!row) throw new FullyRemoteError("Fully Remote Admin isn't set up for this display.", "error");
  const auth: FullyAuth = { kind: row.auth_kind as FullyAuth["kind"], secret: decryptSecret(row.ciphertext, aad(deviceId)) };
  const now = new Date().toISOString();
  try {
    const body = await callFully(row.base_url, cmd, auth, fetcher);
    const update: Database["public"]["Tables"]["device_remote_admin"]["Update"] = { last_status: "ok", last_error: null, last_checked_at: now };
    if (cmd === "getDeviceInfo") update.last_info = pickDeviceInfo(body);
    await admin.from("device_remote_admin").update(update).eq("device_id", deviceId);
    return body;
  } catch (e) {
    const err = e instanceof FullyRemoteError ? e : new FullyRemoteError((e as Error).message, "error");
    await admin.from("device_remote_admin").update({ last_status: err.status, last_error: err.message.slice(0, 500), last_checked_at: now }).eq("device_id", deviceId);
    throw err;
  }
}
