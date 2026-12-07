import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { decryptSecret, encryptSecret } from "@/lib/security/crypto";
import { env } from "@/lib/env";
import type { GoogleEvent } from "./map";

type DB = SupabaseClient<Database>;

export const GOOGLE_SCOPES = [
  "openid",
  "email",
  "https://www.googleapis.com/auth/calendar.calendarlist.readonly",
  "https://www.googleapis.com/auth/calendar.events",
];
const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const REVOKE_URL = "https://oauth2.googleapis.com/revoke";
const API = "https://www.googleapis.com/calendar/v3";

export const googleRedirectUri = () => `${env().NEXT_PUBLIC_APP_URL}/api/integrations/google/callback`;

export function buildAuthUrl(state: string, codeChallenge: string) {
  const p = new URLSearchParams({
    client_id: env().GOOGLE_CLIENT_ID!,
    redirect_uri: googleRedirectUri(),
    response_type: "code",
    scope: GOOGLE_SCOPES.join(" "),
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "true",
    state,
    code_challenge: codeChallenge,
    code_challenge_method: "S256",
  });
  return `${AUTH_URL}?${p}`;
}

export interface TokenSet { access_token: string; refresh_token?: string; expires_at: number; scope?: string; id_token?: string }

export class GoogleError extends Error {
  constructor(message: string, readonly status: number, readonly authExpired = false) { super(message); }
}

async function tokenRequest(body: Record<string, string>, fetcher: typeof fetch): Promise<TokenSet> {
  const res = await fetcher(TOKEN_URL, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(body), signal: AbortSignal.timeout(15_000) });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) throw new GoogleError(`Google token endpoint: ${String(json.error ?? res.status)}`, res.status, json.error === "invalid_grant");
  return { access_token: String(json.access_token), refresh_token: json.refresh_token as string | undefined, expires_at: Date.now() + Number(json.expires_in ?? 3600) * 1000, scope: json.scope as string | undefined, id_token: json.id_token as string | undefined };
}

export function exchangeCode(code: string, verifier: string, fetcher: typeof fetch = fetch) {
  const e = env();
  return tokenRequest({ grant_type: "authorization_code", code, code_verifier: verifier, client_id: e.GOOGLE_CLIENT_ID!, client_secret: e.GOOGLE_CLIENT_SECRET!, redirect_uri: googleRedirectUri() }, fetcher);
}

/** Email claim from an id_token received directly from Google's token endpoint over TLS. */
export function emailFromIdToken(idToken?: string): string | null {
  if (!idToken) return null;
  try {
    const payload = JSON.parse(Buffer.from(idToken.split(".")[1]!, "base64url").toString("utf8")) as { email?: string };
    return payload.email ?? null;
  } catch { return null; }
}

export async function saveTokens(admin: DB, integrationId: string, t: TokenSet) {
  const { error } = await admin.from("integration_secrets").upsert({ integration_id: integrationId, ciphertext: encryptSecret(JSON.stringify(t), `integration:${integrationId}`), updated_at: new Date().toISOString() });
  if (error) throw error;
}

export async function revokeTokens(admin: DB, integrationId: string, fetcher: typeof fetch = fetch) {
  const { data } = await admin.from("integration_secrets").select("ciphertext").eq("integration_id", integrationId).maybeSingle();
  if (!data) return;
  try {
    const t = JSON.parse(decryptSecret(data.ciphertext, `integration:${integrationId}`)) as TokenSet;
    await fetcher(REVOKE_URL, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ token: t.refresh_token ?? t.access_token }), signal: AbortSignal.timeout(10_000) });
  } catch { /* best effort; the secret is deleted regardless */ }
}

/** API client for one integration. Refreshes and re-stores the access token as needed. */
export class GoogleCalendarClient {
  private tokens: TokenSet | null = null;
  constructor(private admin: DB, private integrationId: string, private fetcher: typeof fetch = fetch) {}

  private async token(): Promise<string> {
    if (!this.tokens) {
      const { data } = await this.admin.from("integration_secrets").select("ciphertext").eq("integration_id", this.integrationId).maybeSingle();
      if (!data) throw new GoogleError("No stored credentials — reconnect Google Calendar", 401, true);
      this.tokens = JSON.parse(decryptSecret(data.ciphertext, `integration:${this.integrationId}`)) as TokenSet;
    }
    if (this.tokens.expires_at - Date.now() < 60_000) {
      if (!this.tokens.refresh_token) throw new GoogleError("Access expired — reconnect Google Calendar", 401, true);
      const e = env();
      const fresh = await tokenRequest({ grant_type: "refresh_token", refresh_token: this.tokens.refresh_token, client_id: e.GOOGLE_CLIENT_ID!, client_secret: e.GOOGLE_CLIENT_SECRET! }, this.fetcher);
      this.tokens = { ...this.tokens, ...fresh, refresh_token: fresh.refresh_token ?? this.tokens.refresh_token };
      await saveTokens(this.admin, this.integrationId, this.tokens);
    }
    return this.tokens.access_token;
  }

  async request<T>(path: string, init: { method?: string; query?: Record<string, string | undefined>; body?: unknown } = {}): Promise<T> {
    const url = new URL(API + path);
    for (const [k, v] of Object.entries(init.query ?? {})) if (v !== undefined) url.searchParams.set(k, v);
    const res = await this.fetcher(url, {
      method: init.method ?? "GET",
      headers: { authorization: `Bearer ${await this.token()}`, ...(init.body ? { "content-type": "application/json" } : {}) },
      body: init.body ? JSON.stringify(init.body) : undefined,
      signal: AbortSignal.timeout(20_000),
    });
    if (res.status === 204) return undefined as T;
    const json = (await res.json().catch(() => ({}))) as { error?: { message?: string } } & T;
    if (!res.ok) throw new GoogleError(`Google Calendar API ${res.status}: ${json.error?.message ?? "request failed"}`, res.status, res.status === 401);
    return json;
  }

  listCalendars() {
    return this.request<{ items: { id: string; summary: string; backgroundColor?: string; accessRole: string; primary?: boolean; timeZone?: string }[] }>("/users/me/calendarList", { query: { maxResults: "250" } });
  }

  /** One page of events. With syncToken: incremental; HTTP 410 means the token expired. */
  listEvents(calendarId: string, q: { syncToken?: string; pageToken?: string; timeMin?: string }) {
    return this.request<{ items: GoogleEvent[]; nextPageToken?: string; nextSyncToken?: string; timeZone?: string }>(`/calendars/${encodeURIComponent(calendarId)}/events`, {
      query: { maxResults: "250", showDeleted: "true", singleEvents: "false", syncToken: q.syncToken, pageToken: q.pageToken, timeMin: q.syncToken ? undefined : q.timeMin },
    });
  }

  insertEvent(calendarId: string, body: unknown) { return this.request<GoogleEvent>(`/calendars/${encodeURIComponent(calendarId)}/events`, { method: "POST", body }); }
  patchEvent(calendarId: string, eventId: string, body: unknown) { return this.request<GoogleEvent>(`/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`, { method: "PATCH", body }); }
  deleteEvent(calendarId: string, eventId: string) { return this.request<void>(`/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`, { method: "DELETE" }); }
}
