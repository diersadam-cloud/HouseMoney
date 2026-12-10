/**
 * Calendar file import + worker tests against the local Postgres (no network).
 */
import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync } from "node:fs";
import { admin, newHousehold, addLogin, type DB } from "./helpers";
import { applyExternalEvents } from "@/lib/integrations/apply";
import { parseIcs } from "@/lib/integrations/ics";
import { loadOccurrences } from "@/lib/calendar/queries";
import { createEvent as create, eventInputSchema } from "@/lib/calendar/mutations";
import { handlers } from "@/lib/jobs/handlers";
import { runTick } from "@/lib/jobs/runner";

const createEvent = async (c: DB, householdId: string, memberId: string, input: Record<string, unknown>) => ({ id: await create(c, householdId, memberId, eventInputSchema.parse(input)) });
const fixture = readFileSync(new URL("../fixtures/school.ics", import.meta.url), "utf8");

describe("ICS file import", () => {
  let h: Awaited<ReturnType<typeof newHousehold>>;
  beforeAll(async () => { h = await newHousehold("ics"); });

  it("imports events, exceptions and EXDATEs into a local calendar; re-import updates instead of duplicating", async () => {
    const { data: cal } = await h.owner.client.from("calendars").insert({ household_id: h.householdId, name: "School (imported)" }).select("id,household_id").single();
    const parsed = parseIcs(fixture, "America/New_York");
    const s1 = await applyExternalEvents(admin, cal!, parsed.events, { full: false });
    expect(s1).toMatchObject({ created: 5, deleted: 0, unsupported: 1 }); // the cancelled one is never created
    const s2 = await applyExternalEvents(admin, cal!, parsed.events, { full: false });
    expect(s2.created).toBe(0);

    const range = await loadOccurrences(h.owner.client, h.householdId, new Date("2027-01-01T00:00:00Z"), new Date("2027-04-01T00:00:00Z"));
    const pta = range.occurrences.filter((o) => o.title.startsWith("PTA"));
    expect(pta.map((o) => [o.title, o.start])).toEqual([
      ["PTA meeting", "2027-01-06T00:30:00.000Z"],
      ["PTA meeting (moved)", "2027-02-03T01:00:00.000Z"],
      // March 2 is EXDATE'd
    ]);
    expect(range.occurrences.some((o) => o.title === "Cancelled assembly")).toBe(false);

    // Imported events are ordinary local events: people with edit rights can change them.
    const { data: ev } = await admin.from("calendar_events").select("id").eq("calendar_id", cal!.id).eq("external_id", "pta@fixture.test").single();
    const { data: upd } = await h.owner.client.from("calendar_events").update({ title: "PTA meeting (edited)" }).eq("id", ev!.id).select("id");
    expect(upd).toHaveLength(1);
  });

  it("only Home Assistant integrations can exist; no push job is queued for calendar edits", async () => {
    expect((await admin.from("integrations").insert({ household_id: h.householdId, provider: "ics", display_name: "feed" } as never)).error).not.toBeNull();
    const { data: fam } = await h.owner.client.from("calendars").select("id").eq("household_id", h.householdId).order("created_at").limit(1).single();
    await createEvent(h.owner.client, h.householdId, h.ownerMemberId, { calendarId: fam!.id, title: "Local only", allDay: true, startDate: "2027-05-01", endDate: "2027-05-01", timezone: "America/New_York" });
    const { data: jobs } = await admin.from("jobs").select("kind").eq("household_id", h.householdId).in("kind", ["calendar.push_event", "push.deliver"]);
    expect(jobs).toEqual([]);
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
