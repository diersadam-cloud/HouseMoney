import "server-only";
import type { createAdminClient } from "@/lib/supabase/admin";
import { decryptSecret, encryptSecret } from "@/lib/security/crypto";
import { HomeAssistantClient, HaError } from "./client";

type DB = ReturnType<typeof createAdminClient>;
export interface HaConnection { integrationId: string; displayName: string; status: string; client: HomeAssistantClient }

export async function storeHaSecret(admin: DB, integrationId: string, url: string, token: string) {
  const { error } = await admin.from("integration_secrets").upsert({ integration_id: integrationId, ciphertext: encryptSecret(JSON.stringify({ url, token }), `integration:${integrationId}`), updated_at: new Date().toISOString() });
  if (error) throw error;
}

/** The household's Home Assistant connection (one per household), with a client holding the decrypted token. */
export async function loadHaConnection(admin: DB, householdId: string, fetcher: typeof fetch = fetch): Promise<HaConnection | null> {
  const { data: integ } = await admin.from("integrations").select("id,display_name,status").eq("household_id", householdId).eq("provider", "home_assistant").order("created_at").limit(1).maybeSingle();
  if (!integ) return null;
  const { data: sec } = await admin.from("integration_secrets").select("ciphertext").eq("integration_id", integ.id).maybeSingle();
  if (!sec) throw new HaError("The Home Assistant connection is missing its token. Reconnect it.");
  const { url, token } = JSON.parse(decryptSecret(sec.ciphertext, `integration:${integ.id}`)) as { url: string; token: string };
  return { integrationId: integ.id, displayName: integ.display_name, status: integ.status, client: new HomeAssistantClient(url, token, fetcher) };
}

/** Records the outcome of a real request (never assumed). */
export async function markHa(admin: DB, householdId: string, integrationId: string, ok: boolean, detail: string, authFailed = false) {
  const now = new Date().toISOString();
  await admin.from("integrations").update(ok ? { status: "connected", last_success_at: now, last_error: null }
    : { status: authFailed ? "auth_expired" : "error", last_error_at: now, last_error: detail.slice(0, 1000) }).eq("id", integrationId);
  await admin.from("integration_health").insert({
    household_id: householdId, check_key: `integration:${integrationId}`, status: ok ? "connected" : authFailed ? "auth_expired" : "error", detail: detail.slice(0, 1000),
    corrective_action: ok ? null : authFailed ? "Create a new long-lived access token in Home Assistant and reconnect" : "Check that Home Assistant is running and reachable from the Family Hub server",
  });
}
