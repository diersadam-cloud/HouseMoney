"use client";
import { createBrowserClient } from "@supabase/ssr";
import type { Database } from "./database.types";

/** Browser client — used for Realtime change notifications only (data loads on the server). */
let client: ReturnType<typeof createBrowserClient<Database>> | null = null;
export function getBrowserClient() {
  client ??= createBrowserClient<Database>(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!);
  return client;
}
