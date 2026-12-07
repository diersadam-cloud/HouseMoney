import "server-only";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";

/**
 * Service-role client. Bypasses RLS — use ONLY for: the background worker, device
 * pairing (creating the device's auth user), and integration secret storage.
 * Never pass user-controlled filters without an explicit household check.
 */
let client: ReturnType<typeof createClient<Database>> | null = null;
export function createAdminClient() {
  client ??= createClient<Database>(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return client;
}
