import { describe, it, expect } from "vitest";
import { expand, parseRRule, formatRRule, computeRecurrenceEnd, describeRRule, localParts, RRuleError } from "@/lib/calendar/recurrence";

const NY = "America/New_York";
const iso = (d: Date) => d.toISOString();
const W = (a: string, b: string) => [new Date(a), new Date(b)] as const;

describe("parse/format", () => {
  it("round-trips a rule", () => {
    const s = "FREQ=WEEKLY;INTERVAL=2;BYDAY=TU,TH;UNTIL=20270531T235959Z";
    expect(formatRRule(parseRRule(s))).toBe(s);
    expect(formatRRule(parseRRule("RRULE:FREQ=MONTHLY;BYDAY=-1FR;COUNT=3"))).toBe("FREQ=MONTHLY;BYDAY=-1FR;COUNT=3");
  });
  it("rejects unsupported or contradictory rules", () => {
    expect(() => parseRRule("FREQ=HOURLY")).toThrow(RRuleError);
    expect(() => parseRRule("FREQ=DAILY;COUNT=2;UNTIL=20270101")).toThrow(/COUNT and UNTIL/);
    expect(() => parseRRule("FREQ=WEEKLY;BYDAY=2TU")).toThrow(/Ordinal/);
    expect(() => parseRRule("FREQ=DAILY;BYSETPOS=1")).toThrow(/Unsupported/);
    expect(() => parseRRule("FREQ=DAILY;INTERVAL=0")).toThrow();
  });
  it("describes rules for people", () => {
    expect(describeRRule("FREQ=WEEKLY;BYDAY=TU")).toBe("Weekly on Tue");
    expect(describeRRule("FREQ=MONTHLY;BYDAY=2TU")).toBe("Monthly on the 2nd Tue");
  });
});

describe("timed recurrence across daylight saving time", () => {
  it("keeps 9:00 local time across the March and November transitions", () => {
    const src = { startsAt: new Date("2027-03-12T14:00:00Z"), endsAt: new Date("2027-03-12T15:00:00Z"), timezone: NY, allDay: false, rrule: "FREQ=DAILY;COUNT=4" };
    const occ = expand(src, ...W("2027-03-01T00:00:00Z", "2027-04-01T00:00:00Z"));
    expect(occ.map((o) => iso(o.start))).toEqual([
      "2027-03-12T14:00:00.000Z", // EST (UTC-5)
      "2027-03-13T14:00:00.000Z",
      "2027-03-14T13:00:00.000Z", // EDT begins (UTC-4)
      "2027-03-15T13:00:00.000Z",
    ]);
    for (const o of occ) expect(localParts(o.start, NY).hh).toBe(9);
    const fall = expand({ ...src, startsAt: new Date("2026-10-31T13:00:00Z"), endsAt: new Date("2026-10-31T14:00:00Z") }, ...W("2026-10-30T00:00:00Z", "2026-11-05T00:00:00Z"));
    expect(fall.map((o) => localParts(o.start, NY).hh)).toEqual([9, 9, 9, 9]);
    expect(iso(fall[1]!.start)).toBe("2026-11-01T14:00:00.000Z");
  });

  it("resolves a non-existent wall time (2:30 on spring-forward day) forward", () => {
    const src = { startsAt: new Date("2027-03-13T07:30:00Z"), endsAt: new Date("2027-03-13T08:00:00Z"), timezone: NY, allDay: false, rrule: "FREQ=DAILY;COUNT=2" };
    const [, second] = expand(src, ...W("2027-03-01T00:00:00Z", "2027-04-01T00:00:00Z"));
    expect(localParts(second!.start, NY).hh).toBe(3);
  });

  it("weekly with BYDAY and INTERVAL, until a date (soccer every Tuesday until May)", () => {
    const src = { startsAt: new Date("2027-01-05T22:00:00Z"), endsAt: new Date("2027-01-05T23:30:00Z"), timezone: NY, allDay: false, rrule: "FREQ=WEEKLY;BYDAY=TU;UNTIL=20270531T235959Z" };
    const occ = expand(src, ...W("2027-01-01T00:00:00Z", "2028-01-01T00:00:00Z"));
    expect(occ).toHaveLength(21);
    expect(occ.every((o) => new Date(o.start).getUTCDay() === 2)).toBe(true);
    expect(localParts(occ.at(-1)!.start, NY)).toMatchObject({ m: 5, d: 25, hh: 17 });
    expect(computeRecurrenceEnd(src)!.toISOString()).toBe(occ.at(-1)!.end.toISOString());
  });

  it("every other week on Tue and Thu", () => {
    const src = { startsAt: new Date("2027-01-05T15:00:00Z"), endsAt: new Date("2027-01-05T16:00:00Z"), timezone: NY, allDay: false, rrule: "FREQ=WEEKLY;INTERVAL=2;BYDAY=TU,TH;COUNT=4" };
    expect(expand(src, ...W("2027-01-01T00:00:00Z", "2027-03-01T00:00:00Z")).map((o) => localParts(o.start, NY).d)).toEqual([5, 7, 19, 21]);
  });
});

describe("month-end, leap years and ordinals", () => {
  const at = (s: string, rrule: string) => ({ startsAt: new Date(s), endsAt: new Date(new Date(s).getTime() + 3600e3), timezone: "UTC", allDay: false, rrule });

  it("monthly on the 31st skips short months (RFC 5545), never clamps", () => {
    const occ = expand(at("2027-01-31T10:00:00Z", "FREQ=MONTHLY;COUNT=4"), ...W("2027-01-01T00:00:00Z", "2028-01-01T00:00:00Z"));
    expect(occ.map((o) => iso(o.start).slice(0, 10))).toEqual(["2027-01-31", "2027-03-31", "2027-05-31", "2027-07-31"]);
  });

  it("BYMONTHDAY=-1 gives the last day of each month including leap February", () => {
    const occ = expand(at("2028-01-31T10:00:00Z", "FREQ=MONTHLY;BYMONTHDAY=-1;COUNT=3"), ...W("2028-01-01T00:00:00Z", "2029-01-01T00:00:00Z"));
    expect(occ.map((o) => iso(o.start).slice(0, 10))).toEqual(["2028-01-31", "2028-02-29", "2028-03-31"]);
  });

  it("yearly on Feb 29 occurs only in leap years", () => {
    const occ = expand(at("2028-02-29T10:00:00Z", "FREQ=YEARLY;COUNT=3"), ...W("2028-01-01T00:00:00Z", "2041-01-01T00:00:00Z"));
    expect(occ.map((o) => iso(o.start).slice(0, 10))).toEqual(["2028-02-29", "2032-02-29", "2036-02-29"]);
  });

  it("2nd Tuesday and last Friday of the month", () => {
    const tue = expand(at("2027-01-12T10:00:00Z", "FREQ=MONTHLY;BYDAY=2TU;COUNT=3"), ...W("2027-01-01T00:00:00Z", "2028-01-01T00:00:00Z"));
    expect(tue.map((o) => iso(o.start).slice(0, 10))).toEqual(["2027-01-12", "2027-02-09", "2027-03-09"]);
    const fri = expand(at("2027-01-29T10:00:00Z", "FREQ=MONTHLY;BYDAY=-1FR;COUNT=3"), ...W("2027-01-01T00:00:00Z", "2028-01-01T00:00:00Z"));
    expect(fri.map((o) => iso(o.start).slice(0, 10))).toEqual(["2027-01-29", "2027-02-26", "2027-03-26"]);
  });

  it("yearly Thanksgiving (4th Thursday of November)", () => {
    const occ = expand(at("2026-11-26T17:00:00Z", "FREQ=YEARLY;BYMONTH=11;BYDAY=4TH;COUNT=3"), ...W("2026-01-01T00:00:00Z", "2030-01-01T00:00:00Z"));
    expect(occ.map((o) => iso(o.start).slice(0, 10))).toEqual(["2026-11-26", "2027-11-25", "2028-11-23"]);
  });
});

describe("windows, COUNT and exceptions", () => {
  const src = { startsAt: new Date("2027-01-01T12:00:00Z"), endsAt: new Date("2027-01-01T13:00:00Z"), timezone: "UTC", allDay: false, rrule: "FREQ=DAILY;COUNT=10" };

  it("COUNT counts from DTSTART even when the window starts later", () => {
    const occ = expand(src, ...W("2027-01-08T00:00:00Z", "2027-02-01T00:00:00Z"));
    expect(occ.map((o) => o.start.getUTCDate())).toEqual([8, 9, 10]);
  });
  it("includes an occurrence that started before the window but overlaps it", () => {
    const occ = expand(src, ...W("2027-01-03T12:30:00Z", "2027-01-03T12:45:00Z"));
    expect(occ).toHaveLength(1);
  });
  it("skips cancelled occurrences", () => {
    const occ = expand(src, ...W("2027-01-01T00:00:00Z", "2027-01-04T00:00:00Z"), { cancelled: new Set([new Date("2027-01-02T12:00:00Z").getTime()]) });
    expect(occ.map((o) => o.start.getUTCDate())).toEqual([1, 3]);
  });
  it("infinite rules have no recurrence end", () => {
    expect(computeRecurrenceEnd({ ...src, rrule: "FREQ=WEEKLY" })).toBeNull();
  });
});

describe("all-day events", () => {
  it("multi-day all-day events recur on calendar dates with local midnight bounds", () => {
    const src = { startsAt: new Date("2027-03-13T05:00:00Z"), endsAt: new Date("2027-03-15T04:00:00Z"), timezone: NY, allDay: true, startDate: "2027-03-13", endDate: "2027-03-15", rrule: "FREQ=WEEKLY;COUNT=2" };
    const occ = expand(src, ...W("2027-03-01T00:00:00Z", "2027-04-01T00:00:00Z"));
    expect(occ.map((o) => [o.startDate, o.endDate])).toEqual([["2027-03-13", "2027-03-15"], ["2027-03-20", "2027-03-22"]]);
    // Midnight EST before the switch, midnight EDT after
    expect(iso(occ[0]!.start)).toBe("2027-03-13T05:00:00.000Z");
    expect(iso(occ[1]!.start)).toBe("2027-03-20T04:00:00.000Z");
  });
  it("yearly birthday on plain dates", () => {
    const src = { startsAt: new Date("2020-06-15T04:00:00Z"), endsAt: new Date("2020-06-16T04:00:00Z"), timezone: NY, allDay: true, startDate: "2020-06-15", endDate: "2020-06-16", rrule: "FREQ=YEARLY" };
    const occ = expand(src, ...W("2027-01-01T00:00:00Z", "2028-01-01T00:00:00Z"));
    expect(occ.map((o) => o.startDate)).toEqual(["2027-06-15"]);
  });
});
