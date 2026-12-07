import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { applyExternalEvents, type ApplyStats } from "./apply";
import { parseIcs } from "./ics";
import { GoogleCalendarClient, GoogleError } from "./google/client";
import { googleToExternal, localToGoogle, type GoogleEvent } from "./google/map";
import type { ExternalEvent } from "./external-event";
import { decryptSecret, encryptSecret } from "@/lib/security/crypto";

type DB = SupabaseClient<Database>;
const ICS_MAX_BYTES = 5 * 1024 * 1024;
const INITIAL_LOOKBACK_DAYS = 120;

/** Non-retryable configuration problems (bad URL, revoked access). */
export class PermanentSyncError extends Error {}

export function validateFeedUrl(raw: string): URL {
  let u: URL;
  try { u = new URL(raw.trim().replace(/^webcal:\/\//i, "https://")); } catch { throw new PermanentSyncError("That isn't a valid URL."); }
  if (u.protocol !== "https:" && u.protocol !== "http:") throw new PermanentSyncError("Use an https:// or webcal:// link.");
  // Block obvious internal targets (SSRF). Deployments on private networks can still reach LAN hosts by name.
  const h = u.hostname.toLowerCase();
  if (h === "localhost" || h.endsWith(".localhost") || h.endsWith(".internal") || /^(127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|0\.)/.test(h) || h === "[::1]" || h.startsWith("[fc") || h.startsWith("[fd") || h.startsWith("[fe80")) {
    throw new PermanentSyncError("Links to private or local network addresses aren't allowed.");
  }
  return u;
}

export async function fetchIcs(url: string, fetcher: typeof fetch = fetch): Promise<string> {
  const u = validateFeedUrl(url);
  const res = await fetcher(u, { headers: { accept: "text/calendar, text/plain;q=0.8, */*;q=0.1" }, redirect: "follow", signal: AbortSignal.timeout(20_000) });
  if (res.status === 404 || res.status === 410 || res.status === 401 || res.status === 403) throw new PermanentSyncError(`The feed returned HTTP ${res.status}. Check the link.`);
  if (!res.ok) throw new Error(`Feed returned HTTP ${res.status}`);
  const len = Number(res.headers.get("content-length") ?? 0);
  if (len > ICS_MAX_BYTES) throw new PermanentSyncError("The feed is larger than 5 MB.");
  const text = await res.text();
  if (text.length > ICS_MAX_BYTES) throw new PermanentSyncError("The feed is larger than 5 MB.");
  return text;
}

async function recordRun(admin: DB, base: { household_id: string; integration_id: string; calendar_id: string | null }, direction: "pull" | "push", startedAt: string, stats: ApplyStats | null, error?: string) {
  await admin.from("calendar_sync_runs").insert({
    ...base, direction, status: error ? "failed" : stats && stats.skipped + stats.unsupported > 0 ? "partial" : "succeeded",
    created_count: stats?.created ?? 0, updated_count: stats?.updated ?? 0, deleted_count: stats?.deleted ?? 0, skipped_count: (stats?.skipped ?? 0) + (stats?.unsupported ?? 0),
    error: error?.slice(0, 1000) ?? null, started_at: startedAt, finished_at: new Date().toISOString(),
  });
}

async function markIntegration(admin: DB, integrationId: string, householdId: string, ok: boolean, detail: string, authExpired = false) {
  const now = new Date().toISOString();
  await admin.from("integrations").update(ok
    ? { status: "connected", last_success_at: now, last_error: null }
    : { status: authExpired ? "auth_expired" : "error", last_error_at: now, last_error: detail.slice(0, 1000) }).eq("id", integrationId);
  await admin.from("integration_health").insert({
    household_id: householdId, check_key: `integration:${integrationId}`, status: ok ? "connected" : authExpired ? "auth_expired" : "error",
    detail: detail.slice(0, 1000), corrective_action: ok ? null : authExpired ? "Reconnect the account in Settings → Integrations" : "See the error; the worker retries automatically",
  });
}

export async function syncIntegration(admin: DB, integrationId: string, fetcher: typeof fetch = fetch): Promise<{ stats: ApplyStats[] }> {
  const { data: integ, error } = await admin.from("integrations").select("*").eq("id", integrationId).maybeSingle();
  if (error) throw error;
  if (!integ || integ.status === "disconnected") return { stats: [] };
  const { data: household } = await admin.from("households").select("timezone").eq("id", integ.household_id).single();
  const tz = household?.timezone ?? "UTC";
  try {
    const result = integ.provider === "ics" ? await syncIcs(admin, integ, tz, fetcher)
      : integ.provider === "google_calendar" ? await syncGoogle(admin, integ, tz, fetcher)
      : (() => { throw new PermanentSyncError(`${integ.provider} sync is not implemented yet`); })();
    const total = result.stats.reduce((a, s) => a + s.created + s.updated + s.deleted, 0);
    const unsupported = result.stats.reduce((a, s) => a + s.unsupported, 0);
    await markIntegration(admin, integ.id, integ.household_id, true, `Synced (${total} change${total === 1 ? "" : "s"})${unsupported ? `; ${unsupported} repeating event(s) use rules shown as their first occurrence only` : ""}${result.warning ? `; ${result.warning}` : ""}`);
    return result;
  } catch (e) {
    const authExpired = e instanceof GoogleError && e.authExpired;
    await markIntegration(admin, integ.id, integ.household_id, false, (e as Error).message, authExpired);
    if (authExpired) throw new PermanentSyncError((e as Error).message);
    throw e;
  }
}

type Integ = Database["public"]["Tables"]["integrations"]["Row"];

/** Feed URLs often embed private tokens, so they live encrypted in integration_secrets. */
export async function storeFeedUrl(admin: DB, integrationId: string, url: string) {
  const { error } = await admin.from("integration_secrets").upsert({ integration_id: integrationId, ciphertext: encryptSecret(JSON.stringify({ url }), `integration:${integrationId}`), updated_at: new Date().toISOString() });
  if (error) throw error;
}
async function readFeedUrl(admin: DB, integrationId: string): Promise<string> {
  const { data } = await admin.from("integration_secrets").select("ciphertext").eq("integration_id", integrationId).maybeSingle();
  if (!data) throw new PermanentSyncError("The feed link is missing. Remove the subscription and add it again.");
  return (JSON.parse(decryptSecret(data.ciphertext, `integration:${integrationId}`)) as { url: string }).url;
}

async function syncIcs(admin: DB, integ: Integ, tz: string, fetcher: typeof fetch) {
  const startedAt = new Date().toISOString();
  const { data: cal } = await admin.from("calendars").select("id,household_id").eq("integration_id", integ.id).maybeSingle();
  if (!cal) throw new PermanentSyncError("The calendar for this feed was deleted. Remove the subscription and add it again.");
  const base = { household_id: integ.household_id, integration_id: integ.id, calendar_id: cal.id };
  try {
    const url = await readFeedUrl(admin, integ.id);
    const parsed = parseIcs(await fetchIcs(url, fetcher), tz);
    const stats = await applyExternalEvents(admin, cal, parsed.events, { full: true });
    await admin.from("calendars").update({ last_synced_at: new Date().toISOString() }).eq("id", cal.id);
    await recordRun(admin, base, "pull", startedAt, stats);
    return { stats: [stats], warning: parsed.warnings.slice(0, 3).join("; ") || undefined };
  } catch (e) {
    await recordRun(admin, base, "pull", startedAt, null, (e as Error).message);
    throw e;
  }
}

async function syncGoogle(admin: DB, integ: Integ, tz: string, fetcher: typeof fetch) {
  const client = new GoogleCalendarClient(admin, integ.id, fetcher);
  const { data: cals } = await admin.from("calendars").select("id,household_id,external_id,sync_token").eq("integration_id", integ.id);
  const all: ApplyStats[] = [];
  for (const cal of cals ?? []) {
    const startedAt = new Date().toISOString();
    const base = { household_id: integ.household_id, integration_id: integ.id, calendar_id: cal.id };
    try {
      let full = !cal.sync_token;
      let items: GoogleEvent[] = [];
      let nextSyncToken: string | undefined;
      let calTz = tz;
      const pull = async (syncToken?: string) => {
        items = [];
        let pageToken: string | undefined;
        do {
          const page = await client.listEvents(cal.external_id!, { syncToken, pageToken, timeMin: new Date(Date.now() - INITIAL_LOOKBACK_DAYS * 86400_000).toISOString() });
          items.push(...(page.items ?? []));
          if (page.timeZone) calTz = page.timeZone;
          pageToken = page.nextPageToken;
          nextSyncToken = page.nextSyncToken ?? nextSyncToken;
        } while (pageToken);
      };
      try {
        await pull(cal.sync_token ?? undefined);
      } catch (e) {
        if (e instanceof GoogleError && e.status === 410) { full = true; await pull(undefined); } // sync token expired
        else throw e;
      }
      const external: ExternalEvent[] = items.map((g) => googleToExternal(g, calTz));
      const stats = await applyExternalEvents(admin, cal, external, { full });
      await admin.from("calendars").update({ sync_token: nextSyncToken ?? cal.sync_token, last_synced_at: new Date().toISOString() }).eq("id", cal.id);
      await recordRun(admin, base, "pull", startedAt, stats);
      all.push(stats);
    } catch (e) {
      await recordRun(admin, base, "pull", startedAt, null, (e as Error).message);
      throw e;
    }
  }
  return { stats: all, warning: undefined as string | undefined };
}

/** Pushes one local change on a writable Google calendar. Idempotent per event version. */
export async function pushEvent(admin: DB, eventId: string, fetcher: typeof fetch = fetch): Promise<"pushed" | "skipped"> {
  const { data: ev } = await admin.from("calendar_events").select("*, calendars!inner(external_id, integration_id, source, read_only)").eq("id", eventId).maybeSingle();
  if (!ev || ev.calendars.source !== "google" || ev.calendars.read_only || !ev.calendars.integration_id) return "skipped";
  if (ev.sync_state === "synced") return "skipped"; // a later pull already reconciled it
  const client = new GoogleCalendarClient(admin, ev.calendars.integration_id, fetcher);
  const calId = ev.calendars.external_id!;
  const startedAt = new Date().toISOString();
  const base = { household_id: ev.household_id, integration_id: ev.calendars.integration_id, calendar_id: ev.calendar_id };
  try {
    if (ev.deleted_at) {
      if (ev.external_id) {
        try { await client.deleteEvent(calId, ev.external_id); }
        catch (e) { if (!(e instanceof GoogleError && (e.status === 404 || e.status === 410))) throw e; }
      }
      await admin.from("calendar_events").update({ sync_state: "synced" }).eq("id", ev.id).eq("version", ev.version);
    } else {
      const body = localToGoogle(ev);
      const g = ev.external_id ? await client.patchEvent(calId, ev.external_id, body) : await client.insertEvent(calId, body);
      // Only mark synced if no newer local edit arrived meanwhile (version unchanged).
      await admin.from("calendar_events").update({ external_id: g.id, external_etag: g.etag ?? null, external_updated_at: g.updated ?? null, sync_state: "synced" }).eq("id", ev.id).eq("version", ev.version);
    }
    await recordRun(admin, base, "push", startedAt, { created: ev.external_id ? 0 : 1, updated: ev.external_id && !ev.deleted_at ? 1 : 0, deleted: ev.deleted_at ? 1 : 0, skipped: 0, unsupported: 0 });
    return "pushed";
  } catch (e) {
    await admin.from("calendar_events").update({ sync_state: "push_failed" }).eq("id", ev.id).eq("version", ev.version);
    await recordRun(admin, base, "push", startedAt, null, (e as Error).message);
    if (e instanceof GoogleError && (e.authExpired || e.status === 403)) throw new PermanentSyncError(e.message);
    throw e;
  }
}
