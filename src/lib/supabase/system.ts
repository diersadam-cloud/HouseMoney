import "server-only";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";
import { env } from "@/lib/env";

/**
 * PRIVILEGED client (service role). Use ONLY for explicitly scoped system tasks:
 * - public form workflows through `system_*` SQL functions (rate limits,
 *   newsletter, inquiries, analytics) — never direct table writes;
 * - the email outbox worker;
 * - staff invitation/recovery/revocation via the Auth admin API, AFTER the
 *   caller's own authorization was verified with their session.
 * Every call site is listed in ARCHITECTURE.md ("Privileged operations").
 */
let client: ReturnType<typeof createClient<Database>> | null = null;

export function systemClient() {
  if (!client) {
    client = createClient<Database>(env().NEXT_PUBLIC_SUPABASE_URL, env().SUPABASE_SECRET_KEY, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
  }
  return client;
}
