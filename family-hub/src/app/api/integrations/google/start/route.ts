import { NextResponse, type NextRequest } from "next/server";
import { createHash } from "node:crypto";
import { getContext } from "@/lib/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { googleConfigured } from "@/lib/env";
import { buildAuthUrl } from "@/lib/integrations/google/client";
import { encryptSecret, randomToken, sha256Hex } from "@/lib/security/crypto";

/** Starts Google OAuth (authorization code + PKCE). The state is single-use and bound to this login. */
export async function GET(request: NextRequest) {
  const back = (q: string) => NextResponse.redirect(new URL(`/settings/integrations?${q}`, request.url), 303);
  const ctx = await getContext();
  if (!ctx?.member || ctx.isDevice) return NextResponse.redirect(new URL("/login", request.url), 303);
  if (!ctx.can("integrations", "create")) return back("error=forbidden");
  if (!googleConfigured()) return back("error=google_not_configured");
  const state = randomToken(32);
  const verifier = randomToken(48);
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const stateHash = sha256Hex(state);
  const { error } = await createAdminClient().from("oauth_states").insert({
    state_hash: stateHash, household_id: ctx.household.id, member_id: ctx.member.id, user_id: ctx.userId, provider: "google_calendar",
    code_verifier_ciphertext: encryptSecret(verifier, `oauth:${stateHash}`), expires_at: new Date(Date.now() + 10 * 60_000).toISOString(),
  });
  if (error) return back("error=oauth_state");
  return NextResponse.redirect(buildAuthUrl(state, challenge), 303);
}
