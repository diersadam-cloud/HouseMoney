import { describe, it, expect } from "vitest";
import { googleToExternal, localToGoogle } from "@/lib/integrations/google/map";

describe("Google event mapping", () => {
  it("maps a timed recurring master", () => {
    const e = googleToExternal({ id: "abc", etag: '"1"', status: "confirmed", updated: "2026-12-01T00:00:00Z", summary: "Swim", start: { dateTime: "2027-01-05T17:00:00-05:00", timeZone: "America/New_York" }, end: { dateTime: "2027-01-05T18:00:00-05:00" }, recurrence: ["RRULE:FREQ=WEEKLY;BYDAY=TU"] }, "UTC");
    expect(e).toMatchObject({ uid: "abc", allDay: false, start: "2027-01-05T22:00:00.000Z", end: "2027-01-05T23:00:00.000Z", timezone: "America/New_York", rrule: "FREQ=WEEKLY;BYDAY=TU", recurrenceId: null, cancelled: false });
  });
  it("maps a modified instance to an override of its series", () => {
    const e = googleToExternal({ id: "abc_20270112T220000Z", recurringEventId: "abc", originalStartTime: { dateTime: "2027-01-12T17:00:00-05:00" }, summary: "Swim (late)", start: { dateTime: "2027-01-12T18:00:00-05:00" }, end: { dateTime: "2027-01-12T19:00:00-05:00" } }, "America/New_York");
    expect(e).toMatchObject({ uid: "abc", recurrenceId: "2027-01-12T22:00:00.000Z", start: "2027-01-12T23:00:00.000Z" });
  });
  it("maps a cancelled all-day instance using the series time zone", () => {
    const e = googleToExternal({ id: "d_20270105", recurringEventId: "d", status: "cancelled", originalStartTime: { date: "2027-01-05" } }, "America/Chicago");
    expect(e).toMatchObject({ uid: "d", cancelled: true, recurrenceId: "2027-01-05T06:00:00.000Z" });
  });
  it("builds insert bodies for timed and all-day events", () => {
    expect(localToGoogle({ title: "Dentist", description: null, location: "Main St", all_day: false, starts_at: "2027-01-05T15:00:00.000Z", ends_at: "2027-01-05T16:00:00.000Z", start_date: null, end_date: null, timezone: "America/New_York", rrule: null }))
      .toEqual({ summary: "Dentist", description: "", location: "Main St", start: { dateTime: "2027-01-05T15:00:00.000Z", date: null, timeZone: "America/New_York" }, end: { dateTime: "2027-01-05T16:00:00.000Z", date: null, timeZone: "America/New_York" }, recurrence: [] });
    const allDay = localToGoogle({ title: "Trip", description: null, location: null, all_day: true, starts_at: "x", ends_at: "y", start_date: "2027-02-01", end_date: "2027-02-04", timezone: "UTC", rrule: "FREQ=YEARLY" });
    expect(allDay.start).toEqual({ date: "2027-02-01", dateTime: null, timeZone: "UTC" });
    expect(allDay.recurrence).toEqual(["RRULE:FREQ=YEARLY"]);
  });
});
