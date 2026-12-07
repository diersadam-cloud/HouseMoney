import { describe, it, expect, beforeAll } from "vitest";
import { findConflicts, conflictsFor, findFreeSlots, type BusyItem } from "@/lib/calendar/conflicts";
import { buildOccurrences, type EventRow } from "@/lib/calendar/occurrences";
import { localParts } from "@/lib/calendar/recurrence";

const b = (id: string, s: string, e: string, memberIds: string[], extra: Partial<BusyItem> = {}): BusyItem => ({ id, start: new Date(s), end: new Date(e), memberIds, ...extra });

describe("conflict detection", () => {
  it("flags overlaps that share a member, ignoring all-day and unrelated people", () => {
    const items = [
      b("dentist", "2027-01-05T19:00:00Z", "2027-01-05T20:00:00Z", ["mom", "kid"]),
      b("soccer", "2027-01-05T19:30:00Z", "2027-01-05T21:00:00Z", ["kid"]),
      b("work", "2027-01-05T19:00:00Z", "2027-01-05T22:00:00Z", ["dad"]),
      b("holiday", "2027-01-05T05:00:00Z", "2027-01-06T05:00:00Z", ["kid"], { allDay: true }),
    ];
    const c = findConflicts(items);
    expect(c).toHaveLength(1);
    expect([c[0]!.a.id, c[0]!.b.id].sort()).toEqual(["dentist", "soccer"]);
    expect(c[0]!.memberIds).toEqual(["kid"]);
  });
  it("back-to-back events don't conflict unless travel buffers overlap", () => {
    const a = b("a", "2027-01-05T15:00:00Z", "2027-01-05T16:00:00Z", ["m"]);
    const c = b("c", "2027-01-05T16:00:00Z", "2027-01-05T17:00:00Z", ["m"]);
    expect(findConflicts([a, c])).toHaveLength(0);
    expect(findConflicts([a, { ...c, travelBefore: 20 }])).toHaveLength(1);
    expect(conflictsFor({ ...c, travelBefore: 20 }, [a])).toHaveLength(1);
  });
});

describe("free time search", () => {
  it("finds the earliest slot when everyone is free, within local hours", () => {
    const busy = [b("x", "2027-01-05T13:00:00Z", "2027-01-05T15:00:00Z", ["mom"]), b("y", "2027-01-05T15:00:00Z", "2027-01-05T16:00:00Z", ["kid"])];
    const slots = findFreeSlots(busy, { memberIds: ["mom", "kid"], from: new Date("2027-01-05T13:00:00Z"), to: new Date("2027-01-06T05:00:00Z"), durationMinutes: 60, timeZone: "America/New_York", maxResults: 2 });
    expect(slots[0]!.start.toISOString()).toBe("2027-01-05T16:00:00.000Z");
    for (const s of slots) {
      const h = localParts(s.start, "America/New_York").hh;
      expect(h).toBeGreaterThanOrEqual(8);
      expect(h).toBeLessThan(21);
    }
  });
});

describe("occurrence assembly", () => {
  const base: EventRow = { id: "e1", calendar_id: "c1", title: "Piano", description: null, location: null, category: null, color: null, all_day: false, starts_at: "2027-01-04T22:00:00Z", ends_at: "2027-01-04T23:00:00Z", start_date: null, end_date: null, timezone: "UTC", rrule: "FREQ=DAILY;COUNT=5", visibility: "default", travel_minutes_before: 0, travel_minutes_after: 0, version: 1, created_by_member: null };
  const cal = { id: "c1", name: "Family", color: "#112233", kind: "family", read_only: false, source: "local", visibility: "household", owner_member_id: null, show_on_dashboard: true };
  it("applies cancellations and moved occurrences (including one moved into the window)", () => {
    const occ = buildOccurrences(
      [base],
      [
        { event_id: "e1", original_start: "2027-01-05T22:00:00.000Z", cancelled: true, title: null, description: null, location: null, starts_at: null, ends_at: null },
        { event_id: "e1", original_start: "2027-01-08T22:00:00.000Z", cancelled: false, title: "Piano (moved)", description: null, location: null, starts_at: "2027-01-06T15:00:00Z", ends_at: "2027-01-06T16:00:00Z" },
      ],
      [cal],
      new Map([["e1", ["kid"]]]),
      new Date("2027-01-06T00:00:00Z"),
      new Date("2027-01-07T00:00:00Z"),
    );
    expect(occ.map((o) => [o.title, o.start])).toEqual([
      ["Piano (moved)", "2027-01-06T15:00:00.000Z"],
      ["Piano", "2027-01-06T22:00:00.000Z"],
    ]);
    expect(occ[0]!.memberIds).toEqual(["kid"]);
    expect(occ[0]!.color).toBe("#112233");
  });
});
