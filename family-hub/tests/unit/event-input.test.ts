import { describe, it, expect, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { eventInputSchema, toRow } from "@/lib/calendar/mutations";

const base = { calendarId: "7f1c3c55-3c43-4a63-9d5f-3e8c5b7b2a11", title: "Dentist", timezone: "America/New_York" };

describe("event input", () => {
  it("converts local wall time in the event zone to instants", () => {
    const v = eventInputSchema.parse({ ...base, allDay: false, start: "2027-07-01T15:00", end: "2027-07-01T16:00" });
    const row = toRow(v);
    expect(row.starts_at).toBe("2027-07-01T19:00:00.000Z");
    expect(row.recurrence_end).toBe("2027-07-01T20:00:00.000Z");
  });
  it("stores all-day end dates exclusive", () => {
    const row = toRow(eventInputSchema.parse({ ...base, allDay: true, startDate: "2027-03-13", endDate: "2027-03-14" }));
    expect([row.start_date, row.end_date]).toEqual(["2027-03-13", "2027-03-15"]);
    expect(row.starts_at).toBe("2027-03-13T05:00:00.000Z");
    expect(row.ends_at).toBe("2027-03-15T04:00:00.000Z"); // DST began on the 14th
  });
  it("rejects end before start, bad rules and bad zones", () => {
    expect(eventInputSchema.safeParse({ ...base, allDay: false, start: "2027-07-01T15:00", end: "2027-07-01T14:00" }).success).toBe(false);
    expect(eventInputSchema.safeParse({ ...base, allDay: false, start: "2027-07-01T15:00", end: "2027-07-01T16:00", rrule: "FREQ=SECONDLY" }).success).toBe(false);
    expect(eventInputSchema.safeParse({ ...base, timezone: "Nowhere/Here", allDay: false, start: "2027-07-01T15:00", end: "2027-07-01T16:00" }).success).toBe(false);
  });
});
