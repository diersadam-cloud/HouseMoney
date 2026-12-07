import { NextResponse, type NextRequest } from "next/server";
import { getUserId } from "@/lib/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { decryptSecret, sha256Hex } from "@/lib/security/crypto";
import { emailFromIdToken, exchangeCode, GOOGLE_SCOPES, saveTokens } from "@/lib/integrations/google/client";

export async function GET(request: NextRequest) {
  const back = (q: string) => NextResponse.redirect(new URL(`/settings/integrations?${q}`, request.url), 303);
  const p = request.nextUrl.searchParams;
  const state = p.get("state");
  if (!state) return back("error=oauth_state");
  const admin = createAdminClient();
  const stateHash = sha256Hex(state);
  // Single use: delete and return in one statement.
  const { data: rows } = await admin.from("oauth_states").delete().eq("state_hash", stateHash).select("*");
  const st = rows?.[0];
  const userId = await getUserId();
  if (!st || new Date(st.expires_at) < new Date() || st.user_id !== userId || st.provider !== "google_calendar") return back("error=oauth_state");
  if (p.get("error")) return back(`error=${p.get("error") === "access_denied" ? "google_denied" : "google_error"}`);
  const code = p.get("code");
  if (!code) return back("error=google_error");
  try {
    const tokens = await exchangeCode(code, decryptSecret(st.code_verifier_ciphertext, `oauth:${stateHash}`));
    const granted = (tokens.scope ?? "").split(" ");
    if (!granted.includes("https://www.googleapis.com/auth/calendar.events")) return back("error=google_scopes");
    if (!tokens.refresh_token) return back("error=google_no_refresh");
    const email = emailFromIdToken(tokens.id_token);
    const { data: integ, error } = await admin.from("integrations").insert({
      household_id: st.household_id, provider: "google_calendar", member_id: st.member_id, display_name: "Google Calendar",
      account_label: email, status: "connected", scopes: GOOGLE_SCOPES.filter((s) => granted.includes(s)), last_success_at: new Date().toISOString(),
    }).select("id").single();
    if (error || !integ) return back("error=google_error");
    await saveTokens(admin, integ.id, tokens);
    await admin.from("audit_logs").insert({ household_id: st.household_id, actor_user_id: st.user_id, actor_member_id: st.member_id, action: "integration.connected", entity_type: "integration", entity_id: integ.id, details: { provider: "google_calendar" } });
    return back(`connected=${integ.id}`);
  } catch (e) {
    console.error("google oauth callback failed:", (e as Error).message);
    return back("error=google_error");
  }
}
