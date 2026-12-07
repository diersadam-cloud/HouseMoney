/**
 * Integration sync + worker tests against the local Postgres. External services are
 * replaced by in-process fake `fetch` implementations (no network); live verification
 * against real Google/ICS endpoints is tracked separately in FEATURE_CHECKLIST.md.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { readFileSync } from "node:fs";
import { admin, newHousehold, addLogin, type DB } from "./helpers";
import { applyExternalEvents } from "@/lib/integrations/apply";
import { parseIcs } from "@/lib/integrations/ics";
import { syncIntegration, pushEvent, storeFeedUrl } from "@/lib/integrations/sync";
import { saveTokens } from "@/lib/integrations/google/client";
import { loadOccurrences } from "@/lib/calendar/queries";
import { createEvent as create, eventInputSchema } from "@/lib/calendar/mutations";
import { handlers } from "@/lib/jobs/handlers";
import { runTick } from "@/lib/jobs/runner";

const createEvent = async (c: DB, householdId: string, memberId: string, input: Record<string, unknown>) => ({ id: await create(c, householdId, memberId, eventInputSchema.parse(input)) });
const fixture = readFileSync(new URL("../fixtures/school.ics", import.meta.url), "utf8");
// Fixture integrations are disconnected afterwards so a local dev worker never
// tries them against the real provider.
const fixtureIntegrations: string[] = [];
afterAll(async () => { if (fixtureIntegrations.length) await admin.from("integrations").update({ status: "disconnected" }).in("id", fixtureIntegrations); });
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

async function icsCalendar(householdId: string, memberId: string) {
  const { data: integ } = await admin.from("integrations").insert({ household_id: householdId, provider: "ics", member_id: memberId, display_name: "School", status: "connected", config: { host: "fixture.test" } }).select("id").single();
  fixtureIntegrations.push(integ!.id);
  const { data: cal } = await admin.from("calendars").insert({ household_id: householdId, name: "School", source: "ics", integration_id: integ!.id, external_id: "fixture.test", read_only: true }).select("id,household_id").single();
  return { integrationId: integ!.id, cal: cal! };
}

describe("ICS import", () => {
  let h: Awaited<ReturnType<typeof newHousehold>>;
  beforeAll(async () => { h = await newHousehold("ics"); });

  it("imports events, exceptions and EXDATEs; re-import is idempotent; removed events are tombstoned", async () => {
    const { cal } = await icsCalendar(h.householdId, h.ownerMemberId);
    const parsed = parseIcs(fixture, "America/New_York");
    const s1 = await applyExternalEvents(admin, cal, parsed.events, { full: true });
    expect(s1).toMatchObject({ created: 5, deleted: 0, unsupported: 1 }); // cancelled one is never created
    const s2 = await applyExternalEvents(admin, cal, parsed.events, { full: true });
    expect(s2.created).toBe(0);

    const range = await loadOccurrences(h.owner.client, h.householdId, new Date("2027-01-01T00:00:00Z"), new Date("2027-04-01T00:00:00Z"));
    const pta = range.occurrences.filter((o) => o.title.startsWith("PTA"));
    expect(pta.map((o) => [o.title, o.start])).toEqual([
      ["PTA meeting", "2027-01-06T00:30:00.000Z"],
      ["PTA meeting (moved)", "2027-02-03T01:00:00.000Z"],
      // March 2 is EXDATE'd
    ]);
    expect(range.occurrences.some((o) => o.title === "Cancelled assembly")).toBe(false);

    const without = parsed.events.filter((e) => e.uid !== "picture-day@fixture.test");
    const s3 = await applyExternalEvents(admin, cal, without, { full: true });
    expect(s3.deleted).toBe(1);
    const after = await loadOccurrences(h.owner.client, h.householdId, new Date("2027-01-01T00:00:00Z"), new Date("2027-02-01T00:00:00Z"));
    expect(after.occurrences.some((o) => o.title === "Picture day")).toBe(false);

    // Synced ICS rows are read-only for people (RLS), even admins.
    const { data: ev } = await admin.from("calendar_events").select("id").eq("calendar_id", cal.id).eq("external_id", "pta@fixture.test").single();
    const { data: upd } = await h.owner.client.from("calendar_events").update({ title: "hacked" }).eq("id", ev!.id).select("id");
    expect(upd ?? []).toHaveLength(0);
  });

  it("syncIntegration fetches the stored (encrypted) URL and records run + health", async () => {
    const { integrationId } = await icsCalendar(h.householdId, h.ownerMemberId);
    await storeFeedUrl(admin, integrationId, "https://feeds.example.test/private-token/school.ics");
    const { data: secret } = await admin.from("integration_secrets").select("ciphertext").eq("integration_id", integrationId).single();
    expect(secret!.ciphertext).not.toContain("private-token");
    const seen: string[] = [];
    const fake = (async (u: URL | string) => { seen.push(String(u)); return new Response(fixture, { status: 200 }); }) as typeof fetch;
    await syncIntegration(admin, integrationId, fake);
    expect(seen).toEqual(["https://feeds.example.test/private-token/school.ics"]);
    const { data: integ } = await admin.from("integrations").select("status,last_success_at").eq("id", integrationId).single();
    expect(integ!.status).toBe("connected");
    const { data: runs } = await admin.from("calendar_sync_runs").select("status,created_count").eq("integration_id", integrationId);
    expect(runs![0]).toMatchObject({ status: "partial", created_count: 5 }); // partial: one unsupported rule
    // A failing feed marks the integration in error, with the reason.
    await expect(syncIntegration(admin, integrationId, (async () => new Response("down", { status: 503 })) as typeof fetch)).rejects.toThrow(/503/);
    const { data: bad } = await admin.from("integrations").select("status,last_error").eq("id", integrationId).single();
    expect(bad).toMatchObject({ status: "error", last_error: expect.stringContaining("503") });
  });
});

describe("Google Calendar sync (fake Google API)", () => {
  let h: Awaited<ReturnType<typeof newHousehold>>;
  let integrationId: string;
  let calendarId: string;
  const remote = new Map<string, Record<string, unknown>>();
  const calls: string[] = [];
  let n = 0;
  let expireSyncToken = false;
  const google = (async (input: URL | string, init?: RequestInit) => {
    const u = new URL(String(input));
    const method = init?.method ?? "GET";
    calls.push(`${method} ${u.pathname}`);
    if (u.pathname.endsWith("/events") && method === "POST") {
      const body = JSON.parse(String(init!.body));
      const ev = { ...body, id: `g${++n}`, etag: `"e${n}"`, updated: new Date().toISOString(), status: "confirmed" };
      remote.set(ev.id, ev);
      return json(ev);
    }
    const m = /\/events\/([^/]+)$/.exec(u.pathname);
    if (m && method === "PATCH") {
      const ev = { ...remote.get(m[1]!), ...JSON.parse(String(init!.body)), etag: `"e${++n}"`, updated: new Date().toISOString() };
      remote.set(m[1]!, ev);
      return json(ev);
    }
    if (m && method === "DELETE") { remote.delete(m[1]!); return new Response(null, { status: 204 }); }
    if (u.pathname.endsWith("/events") && method === "GET") {
      if (u.searchParams.get("syncToken") && expireSyncToken) { expireSyncToken = false; return json({ error: { message: "Sync token is no longer valid" } }, 410); }
      return json({ items: [...remote.values()], nextSyncToken: `tok${n}`, timeZone: "America/New_York" });
    }
    return json({ error: { message: "unexpected" } }, 500);
  }) as typeof fetch;

  beforeAll(async () => {
    h = await newHousehold("google");
    const { data: integ } = await admin.from("integrations").insert({ household_id: h.householdId, provider: "google_calendar", member_id: h.ownerMemberId, display_name: "Google Calendar", status: "connected" }).select("id").single();
    integrationId = integ!.id;
    fixtureIntegrations.push(integrationId);
    await saveTokens(admin, integrationId, { access_token: "fake-access", refresh_token: "fake-refresh", expires_at: Date.now() + 3600_000 });
    const { data: cal } = await admin.from("calendars").insert({ household_id: h.householdId, name: "Mom (Google)", source: "google", integration_id: integrationId, external_id: "primary", read_only: false }).select("id").single();
    calendarId = cal!.id;
  });

  it("a local edit on a two-way calendar enqueues a push; the push creates, updates and deletes in Google", async () => {
    const ev = await createEvent(h.owner.client, h.householdId, h.ownerMemberId, { calendarId, title: "Dentist", allDay: false, start: "2027-01-05T10:00", end: "2027-01-05T11:00", timezone: "America/New_York" });
    const { data: jobs } = await admin.from("jobs").select("kind,payload").eq("household_id", h.householdId).eq("kind", "calendar.push_event");
    expect(jobs!.length).toBeGreaterThan(0);
    expect(await pushEvent(admin, ev.id, google)).toBe("pushed");
    const { data: row } = await admin.from("calendar_events").select("external_id,sync_state,version").eq("id", ev.id).single();
    expect(row).toMatchObject({ external_id: "g1", sync_state: "synced" });
    expect(remote.get("g1")).toMatchObject({ summary: "Dentist", start: { dateTime: "2027-01-05T15:00:00.000Z", timeZone: "America/New_York" } });
    // pushes of an already-synced version are no-ops (idempotent retries)
    expect(await pushEvent(admin, ev.id, google)).toBe("skipped");

    const { error: ue } = await h.owner.client.from("calendar_events").update({ title: "Dentist (Dr. Lee)" }).eq("id", ev.id).eq("version", row!.version);
    expect(ue).toBeNull();
    expect(await pushEvent(admin, ev.id, google)).toBe("pushed");
    expect(remote.get("g1")!.summary).toBe("Dentist (Dr. Lee)");
  });

  it("pulls remote changes, bumps the version, handles 410 by resyncing, and never echoes a push", async () => {
    const before = calls.length;
    const pushJobs = async () => (await admin.from("jobs").select("id", { count: "exact", head: true }).eq("household_id", h.householdId).eq("kind", "calendar.push_event")).count;
    const pushesBefore = await pushJobs();
    await syncIntegration(admin, integrationId, google);
    const { data: c1 } = await admin.from("calendars").select("sync_token").eq("id", calendarId).single();
    expect(c1!.sync_token).toMatch(/^tok/);
    // Remote edit in Google
    remote.set("g1", { ...remote.get("g1")!, summary: "Dentist — moved", etag: '"remote2"', updated: new Date(Date.now() + 1000).toISOString() });
    remote.set("g99", { id: "g99", etag: '"x"', status: "confirmed", summary: "Added in Google", start: { date: "2027-01-08" }, end: { date: "2027-01-09" } });
    expireSyncToken = true;
    await syncIntegration(admin, integrationId, google);
    const { data: rows } = await admin.from("calendar_events").select("title,sync_state,version,all_day,start_date").eq("calendar_id", calendarId).is("deleted_at", null).order("title");
    expect(rows!.map((r) => r.title)).toEqual(["Added in Google", "Dentist — moved"]);
    expect(rows!.every((r) => r.sync_state === "synced")).toBe(true);
    expect(rows![0]).toMatchObject({ all_day: true, start_date: "2027-01-08" });
    // Sync writes run as the service role: no push jobs were enqueued for them.
    expect(await pushJobs()).toBe(pushesBefore);
    expect(calls.slice(before).filter((c) => c.startsWith("GET")).length).toBe(3); // initial, 410, full resync
    // Remote deletion → tombstone
    remote.delete("g99");
    remote.set("g99", { id: "g99", status: "cancelled" });
    await syncIntegration(admin, integrationId, google);
    const { data: gone } = await admin.from("calendar_events").select("deleted_at").eq("calendar_id", calendarId).eq("external_id", "g99").single();
    expect(gone!.deleted_at).not.toBeNull();
  });

  it("expired Google access marks the integration for reconnection", async () => {
    const denied = (async () => json({ error: { message: "Invalid Credentials" } }, 401)) as typeof fetch;
    await expect(syncIntegration(admin, integrationId, denied)).rejects.toThrow(/401/);
    const { data } = await admin.from("integrations").select("status").eq("id", integrationId).single();
    expect(data!.status).toBe("auth_expired");
    await admin.from("integrations").update({ status: "connected" }).eq("id", integrationId);
  });
});

describe("reminders job", () => {
  it("creates each reminder once, only for the right people", async () => {
    const h = await newHousehold("rem");
    const teen = await addLogin(h.owner.client, h.householdId, "teen");
    const { data: fam } = await h.owner.client.from("calendars").select("id").eq("household_id", h.householdId).single();
    const { data: adultsCal } = await h.owner.client.from("calendars").insert({ household_id: h.householdId, name: "Grown-ups", visibility: "adults" }).select("id").single();
    const start = new Date(Date.now() + 10 * 60_000);
    const local = (d: Date) => new Intl.DateTimeFormat("sv-SE", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).format(d).replace(" ", "T");
    const base = { allDay: false, start: local(start), end: local(new Date(start.getTime() + 3600_000)), timezone: "America/New_York", reminders: [10] };
    await createEvent(h.owner.client, h.householdId, h.ownerMemberId, { ...base, calendarId: fam!.id, title: "Soccer pickup", memberIds: [teen.memberId] });
    await createEvent(h.owner.client, h.householdId, h.ownerMemberId, { ...base, calendarId: adultsCal!.id, title: "Gift shopping" });

    const ctx = { admin, fetcher: fetch, now: () => new Date(start.getTime() - 9 * 60_000) };
    await handlers["calendar.reminders"]!({}, ctx, { household_id: null, id: 0 });
    await handlers["calendar.reminders"]!({}, ctx, { household_id: null, id: 0 }); // second tick: deduped
    const { data: all } = await admin.from("notifications").select("title,member_id,sensitive").eq("household_id", h.householdId).order("title");
    expect(all).toEqual([
      { title: "Gift shopping", member_id: null, sensitive: true },
      { title: "Soccer pickup", member_id: teen.memberId, sensitive: false },
    ]);
    const { data: teenSees } = await teen.client.from("notifications").select("title").eq("household_id", h.householdId);
    expect(teenSees!.map((n) => n.title)).toEqual(["Soccer pickup"]);
    const { data: ownerSees } = await h.owner.client.from("notifications").select("title").eq("household_id", h.householdId);
    expect(ownerSees!.map((n) => n.title)).toEqual(["Gift shopping"]);
  });
});

describe("worker tick", () => {
  it("runs due jobs and dead-letters unknown kinds without retrying", async () => {
    const h = await newHousehold("tick");
    await admin.from("jobs").insert({ household_id: h.householdId, kind: "nonexistent.kind", idempotency_key: `t-${h.householdId}` });
    const r = await runTick(admin, { workerId: "test-worker", limit: 100, fetcher: (async () => new Response("offline", { status: 503 })) as typeof fetch });
    const mine = r.results.find((x) => x.kind === "nonexistent.kind");
    expect(mine?.status).toBe("dead");
    const { data } = await admin.from("jobs").select("status,attempts,last_error").eq("idempotency_key", `t-${h.householdId}`).single();
    expect(data).toMatchObject({ status: "dead", attempts: 1, last_error: expect.stringContaining("No handler") });
  });
});
