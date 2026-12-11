/**
 * Where the API lives, read at runtime so one built image works for any installation.
 *  - SUPABASE_PUBLIC_URL / SUPABASE_ANON_KEY: what browsers use (offline deployment: https://familyhub.home.arpa).
 *  - SUPABASE_INTERNAL_URL: what the server uses inside Docker (plain HTTP on the private network).
 *  - NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: development fallback.
 * Browsers get the public values from a <meta name="fh-config"> tag rendered by the root layout.
 */
export function serverSupabaseConfig() {
  const publicUrl = process.env.SUPABASE_PUBLIC_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "";
  return {
    publicUrl,
    url: process.env.SUPABASE_INTERNAL_URL || publicUrl,
    anonKey: process.env.SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || "",
    cookieName: authCookieName(publicUrl),
  };
}

/** Same name supabase-js would derive from the public URL, so browser and server share the session cookie. */
export function authCookieName(publicUrl: string) {
  try { return `sb-${new URL(publicUrl).hostname.split(".")[0]}-auth-token`; } catch { return "sb-familyhub-auth-token"; }
}
