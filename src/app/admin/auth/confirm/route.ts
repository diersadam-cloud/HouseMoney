import { NextResponse, type NextRequest } from "next/server";
import { createUserClient } from "@/lib/supabase/server";

/**
 * Exchanges a one-time invite/recovery token hash for a session (server-side
 * PKCE-less OTP verification, per Supabase SSR guidance), then sends the user
 * to set a password. Tokens arrive only through our outbox emails.
 */
export async function GET(req: NextRequest) {
  const url = req.nextUrl;
  const tokenHash = url.searchParams.get("token_hash") ?? "";
  const type = url.searchParams.get("type");
  const fail = new URL("/admin/login?error=link", req.url);
  if (!/^[A-Za-z0-9_-]{10,200}$/.test(tokenHash) || (type !== "invite" && type !== "recovery")) return NextResponse.redirect(fail);
  const supabase = await createUserClient();
  const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
  if (error) return NextResponse.redirect(fail);
  const res = NextResponse.redirect(new URL("/admin/set-password", req.url));
  res.headers.set("Cache-Control", "private, no-store");
  return res;
}
