import "server-only";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";

type DB = SupabaseClient<Database>;
const ACCESS_TTL_S = 3600, REFRESH_TTL_DAYS = 365;

/** Account-linking settings from the Alexa developer console (all four are needed). */
export function alexaConfig(env: NodeJS.ProcessEnv = process.env) {
  const clientId = env.ALEXA_CLIENT_ID, clientSecret = env.ALEXA_CLIENT_SECRET, skillId = env.ALEXA_SKILL_ID;
  const redirects = (env.ALEXA_REDIRECT_URIS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  return clientId && clientSecret && skillId && redirects.length ? { clientId, clientSecret, skillId, redirects } : null;
}

export const hashToken = (t: string) => createHash("sha256").update(t).digest("hex");
const token = (prefix: string) => `${prefix}_${randomBytes(32).toString("base64url")}`;
const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

export function clientAuthOk(cfg: NonNullable<ReturnType<typeof alexaConfig>>, id: string | null, secret: string | null) {
  return Boolean(id && secret && same(id, cfg.clientId) && same(secret, cfg.clientSecret));
}

/** Redirect URIs must be exactly one of those configured (Amazon lists them in the console). */
export function redirectAllowed(cfg: NonNullable<ReturnType<typeof alexaConfig>>, uri: string) {
  return cfg.redirects.includes(uri);
}

export async function issueCode(admin: DB, a: { householdId: string; memberId: string; userId: string; redirectUri: string }) {
  const code = token("fhc");
  const { error } = await admin.from("alexa_auth_codes").insert({ code_hash: hashToken(code), link_household_id: a.householdId, member_id: a.memberId, user_id: a.userId, redirect_uri: a.redirectUri });
  if (error) throw new Error(error.message);
  return code;
}

async function issueTokens(admin: DB, linkId: string) {
  const access = token("fha"), refresh = token("fhr");
  const now = Date.now();
  const { error } = await admin.from("alexa_tokens").insert([
    { token_hash: hashToken(access), link_id: linkId, kind: "access", expires_at: new Date(now + ACCESS_TTL_S * 1000).toISOString() },
    { token_hash: hashToken(refresh), link_id: linkId, kind: "refresh", expires_at: new Date(now + REFRESH_TTL_DAYS * 86400_000).toISOString() },
  ]);
  if (error) throw new Error(error.message);
  return { access_token: access, refresh_token: refresh, token_type: "bearer", expires_in: ACCESS_TTL_S };
}

export class OAuthError extends Error { constructor(public code: "invalid_grant" | "invalid_request" | "invalid_client" | "unsupported_grant_type", message: string) { super(message); } }

/** Authorization code → tokens. Codes are single-use, 5 minutes, and bound to their redirect URI. */
export async function exchangeCode(admin: DB, code: string, redirectUri: string) {
  const { data: c } = await admin.from("alexa_auth_codes").select("*").eq("code_hash", hashToken(code)).maybeSingle();
  if (!c || c.used_at || new Date(c.expires_at) < new Date() || c.redirect_uri !== redirectUri) throw new OAuthError("invalid_grant", "invalid or expired code");
  const { data: claimed } = await admin.from("alexa_auth_codes").update({ used_at: new Date().toISOString() }).eq("code_hash", c.code_hash).is("used_at", null).select("code_hash");
  if (!claimed?.length) throw new OAuthError("invalid_grant", "code already used");
  const { data: m } = await admin.from("members").select("id,is_active,user_id").eq("id", c.member_id).single();
  if (!m?.is_active || m.user_id !== c.user_id) throw new OAuthError("invalid_grant", "member no longer active");
  const { data: link, error } = await admin.from("alexa_links").insert({ household_id: c.link_household_id, member_id: c.member_id, user_id: c.user_id }).select("id").single();
  if (error) throw new Error(error.message);
  return issueTokens(admin, link.id);
}

/** Refresh token rotation: the old refresh token stops working. */
export async function refreshTokens(admin: DB, refresh: string) {
  const { data: t } = await admin.from("alexa_tokens").select("token_hash,link_id,kind,expires_at,revoked_at, alexa_links!inner(revoked_at)").eq("token_hash", hashToken(refresh)).maybeSingle();
  if (!t || t.kind !== "refresh" || t.revoked_at || t.alexa_links.revoked_at || new Date(t.expires_at) < new Date()) throw new OAuthError("invalid_grant", "invalid refresh token");
  await admin.from("alexa_tokens").update({ revoked_at: new Date().toISOString() }).eq("token_hash", t.token_hash);
  return issueTokens(admin, t.link_id);
}

/** Access token → linked member, or null. */
export async function resolveAccessToken(admin: DB, access: string | undefined | null) {
  if (!access) return null;
  const { data: t } = await admin.from("alexa_tokens").select("kind,expires_at,revoked_at, alexa_links!inner(id,household_id,member_id,revoked_at)").eq("token_hash", hashToken(access)).maybeSingle();
  if (!t || t.kind !== "access" || t.revoked_at || t.alexa_links.revoked_at || new Date(t.expires_at) < new Date()) return null;
  const { data: m } = await admin.from("members").select("id,household_id,display_name,role,is_active").eq("id", t.alexa_links.member_id).single();
  if (!m?.is_active) return null;
  await admin.from("alexa_links").update({ last_used_at: new Date().toISOString() }).eq("id", t.alexa_links.id);
  return { linkId: t.alexa_links.id, member: m };
}
