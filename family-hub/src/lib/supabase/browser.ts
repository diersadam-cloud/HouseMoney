"use client";
import { createBrowserClient } from "@supabase/ssr";
import type { Database } from "./database.types";
import { authCookieName } from "./config";

/** Browser client — used for Realtime change notifications only (data loads on the server). */
let client: ReturnType<typeof createBrowserClient<Database>> | null = null;
export function getBrowserClient() {
  if (!client) {
    // Rendered by the root layout from the server's runtime environment.
    const meta = document.querySelector<HTMLMetaElement>('meta[name="fh-config"]');
    const cfg = meta ? (JSON.parse(meta.content) as { url: string; key: string }) : { url: process.env.NEXT_PUBLIC_SUPABASE_URL!, key: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY! };
    client = createBrowserClient<Database>(cfg.url, cfg.key, { cookieOptions: { name: authCookieName(cfg.url) } });
  }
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
