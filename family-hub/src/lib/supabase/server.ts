import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import type { Database } from "./database.types";
import { serverSupabaseConfig } from "./config";

export const PROFILE_COOKIE = "fh_profile";

/**
 * Supabase client bound to the caller's session. Every query runs as the caller,
 * so RLS is the authorization boundary. On a paired display, the PIN-verified
 * profile-session token (httpOnly cookie) is forwarded as `x-fh-profile`; the
 * database resolves the acting member from its hash.
 */
export async function createUserClient() {
  const cookieStore = await cookies();
  const profile = cookieStore.get(PROFILE_COOKIE)?.value;
  const cfg = serverSupabaseConfig();
  return createServerClient<Database>(cfg.url, cfg.anonKey, {
    cookieOptions: { name: cfg.cookieName },
    global: { headers: profile && /^[0-9a-f]{64}$/.test(profile) ? { "x-fh-profile": profile } : {} },
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll(list) {
        try {
          for (const { name, value, options } of list) cookieStore.set(name, value, options);
        } catch {
          // Server Components cannot set cookies; the proxy refreshes sessions.
        }
      },
    },
  });
}
