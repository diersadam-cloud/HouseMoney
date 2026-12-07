import { describe, it, expect, beforeAll } from "vitest";
import pg from "pg";
import { newHousehold } from "./helpers";
import { createEvent, updateEvent, deleteEvent, eventInputSchema, MutationError } from "@/lib/calendar/mutations";
import { loadOccurrences } from "@/lib/calendar/queries";
import { ROLES, MODULES, ACTIONS, defaultPermission } from "@/lib/permissions/defaults";

describe("permission defaults parity (SQL is authoritative; TS mirrors it for UI)", () => {
  it("matches for every role/module/action", async () => {
    const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
    await client.connect();
    try {
      for (const r of ROLES) for (const m of MODULES) for (const a of ACTIONS) {
        const { rows } = await client.query("select app.default_permission($1::member_role, $2, $3) as v", [r, m, a]);
        expect(rows[0].v, `${r}/${m}/${a}`).toBe(defaultPermission(r, m, a));
      }
    } finally {
      await client.end();
    }
  });
});

describe("recurring event edit scopes", () => {
  let h: Awaited<ReturnType<typeof newHousehold>>;
  let cal: string;
  const tz = "America/New_York";
  const window = [new Date("2027-01-01T00:00:00Z"), new Date("2027-02-01T00:00:00Z")] as const;
  const input = (extra: Record<string, unknown> = {}) =>
    eventInputSchema.parse({ calendarId: cal, title: "Swim", allDay: false, start: "2027-01-04T17:00", end: "2027-01-04T18:00", timezone: tz, rrule: "FREQ=WEEKLY;BYDAY=MO;COUNT=4", ...extra });
  const occ = async () => (await loadOccurrences(h.owner.client, h.householdId, ...window)).occurrences;

  beforeAll(async () => {
    h = await newHousehold("scopes");
    cal = (await h.owner.client.from("calendars").select("id").eq("household_id", h.householdId).single()).data!.id;
  });

  it("creates a series with members and reminders", async () => {
    const id = await createEvent(h.owner.client, h.householdId, h.ownerMemberId, input({ memberIds: [h.ownerMemberId], reminders: [15, 60] }));
    const o = await occ();
    expect(o.map((x) => x.start)).toEqual(["2027-01-04T22:00:00.000Z", "2027-01-11T22:00:00.000Z", "2027-01-18T22:00:00.000Z", "2027-01-25T22:00:00.000Z"]);
    expect(o[0]!.memberIds).toEqual([h.ownerMemberId]);
    const { data: rem } = await h.owner.client.from("event_reminders").select("minutes_before").eq("event_id", id).order("minutes_before");
    expect(rem!.map((r) => r.minutes_before)).toEqual([15, 60]);
  });

  it("edits only this occurrence", async () => {
    const [, second] = await occ();
    await updateEvent(h.owner.client, h.householdId, h.ownerMemberId, second!.eventId, second!.version, input({ title: "Swim (pool closed → lake)", start: "2027-01-12T09:00", end: "2027-01-12T10:00" }), "this", second!.originalStart);
    const o = await occ();
    expect(o.map((x) => x.title)).toEqual(["Swim", "Swim (pool closed → lake)", "Swim", "Swim"]);
    expect(o[1]!.start).toBe("2027-01-12T14:00:00.000Z");
  });

  it("deletes only this occurrence", async () => {
    const o = await occ();
    await deleteEvent(h.owner.client, o[2]!.eventId, o[2]!.version, "this", h.householdId, o[2]!.originalStart);
    expect((await occ()).length).toBe(3);
  });

  it("this-and-following splits the series and preserves the remaining COUNT", async () => {
    const o = await occ();
    const last = o.at(-1)!; // 4th occurrence (Jan 25)
    await updateEvent(h.owner.client, h.householdId, h.ownerMemberId, last.eventId, last.version, input({ title: "Swim team", start: "2027-01-25T18:00", end: "2027-01-25T19:00" }), "following", last.originalStart);
    const after = await occ();
    expect(after.map((x) => x.title)).toEqual(["Swim", "Swim (pool closed → lake)", "Swim team"]);
    expect(after.at(-1)!.start).toBe("2027-01-25T23:00:00.000Z");
    const { data: series } = await h.owner.client.from("calendar_events").select("rrule").eq("household_id", h.householdId).order("created_at");
    expect(series!.map((s) => s.rrule)).toEqual(["FREQ=WEEKLY;BYDAY=MO;UNTIL=20270125T215959Z", "FREQ=WEEKLY;BYDAY=MO;COUNT=1"]);
  });

  it("rejects stale versions", async () => {
    const [first] = await occ();
    await expect(updateEvent(h.owner.client, h.householdId, h.ownerMemberId, first!.eventId, first!.version - 1, input(), "all")).rejects.toThrow(MutationError);
  });
});
