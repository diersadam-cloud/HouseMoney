import { describe, it, expect } from "vitest";
import { planReminders } from "@/lib/jobs/reminders";
import type { CalendarRow, DisplayOccurrence } from "@/lib/calendar/occurrences";

const cal = (id: string, visibility: string, owner: string | null = null): CalendarRow => ({ id, name: id, color: "#000000", kind: "family", read_only: false, source: "local", visibility, owner_member_id: owner, show_on_dashboard: true });
const occ = (o: Partial<DisplayOccurrence>): DisplayOccurrence => ({
  key: "k", eventId: "e1", calendarId: "fam", calendarName: "Family", color: "#000000", title: "Dentist", description: null, location: null, allDay: false,
  start: "2027-01-05T15:00:00.000Z", end: "2027-01-05T16:00:00.000Z", originalStart: "2027-01-05T15:00:00.000Z", recurring: false, rrule: null, isException: false,
  memberIds: [], readOnly: false, visibility: "default", version: 1, travelBefore: 0, travelAfter: 0, timezone: "America/New_York", category: null, reminders: [30], createdBy: "parent", ...o,
});
const members = [{ id: "parent", role: "adult", kind: "person" }, { id: "kid", role: "child", kind: "person" }, { id: "dog", role: "guest", kind: "pet" }];
const cals = [cal("fam", "household"), cal("adults", "adults"), cal("mine", "private", "parent")];
const at = (iso: string) => new Date(iso);
const plan = (o: DisplayOccurrence[], now: string) => planReminders(o, cals, members, at(now), 15 * 60_000, "America/New_York");

describe("reminder planning", () => {
  it("fires inside the lookback window only", () => {
    expect(plan([occ({})], "2027-01-05T14:29:00Z")).toHaveLength(0);
    const due = plan([occ({})], "2027-01-05T14:31:00Z");
    expect(due).toHaveLength(1);
    expect(due[0]).toMatchObject({ memberId: null, sensitive: false, title: "Dentist", link: "/calendar?date=2027-01-05" });
    expect(due[0]!.body).toMatch(/Starts in 30 minutes · 10am/);
    expect(plan([occ({})], "2027-01-05T14:50:00Z")).toHaveLength(0); // >15 min late: skipped
  });
  it("targets attendees (people only) with stable dedupe keys", () => {
    const due = plan([occ({ memberIds: ["kid", "dog"] })], "2027-01-05T14:31:00Z");
    expect(due.map((d) => d.memberId)).toEqual(["kid"]);
    expect(due[0]!.dedupeKey).toBe("rem:e1:2027-01-05T15:00:00.000Z:30:kid");
  });
  it("never sends private or adults-only reminders to children", () => {
    const priv = plan([occ({ calendarId: "mine" })], "2027-01-05T14:31:00Z");
    expect(priv).toEqual([expect.objectContaining({ memberId: "parent", sensitive: true })]);
    const privEvent = plan([occ({ visibility: "private", memberIds: ["kid"] })], "2027-01-05T14:31:00Z");
    expect(privEvent).toEqual([expect.objectContaining({ memberId: "parent", sensitive: true })]);
    const adults = plan([occ({ calendarId: "adults", memberIds: ["kid", "parent"] })], "2027-01-05T14:31:00Z");
    expect(adults.map((d) => d.memberId)).toEqual(["parent"]);
    const adultsNoAttendee = plan([occ({ calendarId: "adults" })], "2027-01-05T14:31:00Z");
    expect(adultsNoAttendee).toEqual([expect.objectContaining({ memberId: null, sensitive: true })]);
  });
  it("supports multiple offsets", () => {
    const due = plan([occ({ reminders: [30, 0, 1440] })], "2027-01-05T15:00:00Z");
    expect(due).toHaveLength(1);
    expect(due[0]!.body).toMatch(/^Starting now/);
  });
});
