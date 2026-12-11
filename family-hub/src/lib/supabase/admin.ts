import "server-only";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";
import { serverSupabaseConfig } from "./config";

/**
 * Service-role client. Bypasses RLS — use ONLY for: the background worker, device
 * pairing (creating the device's auth user), and integration secret storage.
 * Never pass user-controlled filters without an explicit household check.
 */
let client: ReturnType<typeof createClient<Database>> | null = null;
export function createAdminClient() {
  client ??= createClient<Database>(serverSupabaseConfig().url, process.env.SUPABASE_SECRET_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return client;
}
