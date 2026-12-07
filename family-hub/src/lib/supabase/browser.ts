"use client";
import { createBrowserClient } from "@supabase/ssr";
import type { Database } from "./database.types";

/** Browser client — used for Realtime change notifications only (data loads on the server). */
let client: ReturnType<typeof createBrowserClient<Database>> | null = null;
export function getBrowserClient() {
  client ??= createBrowserClient<Database>(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!);
  return client;
}

/**
 * Subscribes once the signed-in session's token is on the Realtime socket. Joining
 * earlier authenticates with the publishable key, RLS sees no role, and Realtime
 * rejects the channel's filters ("invalid column for filter").
 */
export async function realtimeReady() {
  const supabase = getBrowserClient();
  const { data } = await supabase.auth.getSession();
  if (data.session) await supabase.realtime.setAuth(data.session.access_token);
  return supabase;
}
