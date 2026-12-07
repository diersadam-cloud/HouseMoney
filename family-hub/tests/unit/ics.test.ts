import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { parseIcs, parseDuration, unfold, parseLine } from "@/lib/integrations/ics";
import { toEventRow } from "@/lib/integrations/external-event";
import { validateFeedUrl } from "@/lib/integrations/sync";

const fixture = readFileSync(new URL("../fixtures/school.ics", import.meta.url), "utf8");

describe("ICS parsing", () => {
  const r = parseIcs(fixture, "America/New_York");
  const by = (uid: string, rid = false) => r.events.find((e) => e.uid === uid && Boolean(e.recurrenceId) === rid)!;

  it("reads the calendar name and every VEVENT (ignoring nested VALARM)", () => {
    expect(r.calendarName).toBe("Lincoln Elementary (test fixture)");
    expect(r.events).toHaveLength(7);
  });
  it("handles all-day ranges and text escapes", () => {
    const e = by("winter-break@fixture.test");
    expect(e).toMatchObject({ allDay: true, startDate: "2026-12-21", endDate: "2027-01-04", title: "Winter break, no school" });
  });
  it("converts TZID wall times to instants and unfolds/unescapes text", () => {
    const e = by("pta@fixture.test");
    expect(e.start).toBe("2027-01-06T00:30:00.000Z"); // 18:30 CST
    expect(e.timezone).toBe("America/Chicago");
    expect(e.location).toBe("Library; Room 2");
    expect(e.description).toBe("Agenda:\nBudget review");
    expect(e.rrule).toBe("FREQ=MONTHLY;BYDAY=1TU;COUNT=6");
    expect(e.exdates).toEqual(["2027-03-03T00:30:00.000Z"]);
    expect(e.updated).toBe("2026-12-02T08:00:00.000Z");
  });
  it("parses RECURRENCE-ID overrides", () => {
    const o = by("pta@fixture.test", true);
    expect(o.recurrenceId).toBe("2027-02-03T00:30:00.000Z");
    expect(o.start).toBe("2027-02-03T01:00:00.000Z");
  });
  it("supports DURATION, STATUS:CANCELLED and warns on unknown zones", () => {
    expect(by("picture-day@fixture.test").end).toBe("2027-01-15T17:00:00.000Z");
    expect(by("cancelled@fixture.test").cancelled).toBe(true);
    expect(by("odd-tz@fixture.test").timezone).toBe("America/New_York");
    expect(r.warnings.join(" ")).toMatch(/Custom Eastern/);
  });
  it("flags recurrence rules Family Hub can't expand instead of dropping the event", () => {
    const { row, unsupportedRule } = toEventRow(by("setpos@fixture.test"));
    expect(unsupportedRule).toBe(true);
    expect(row.rrule).toBeNull();
    expect(row.title).toBe("Last weekday of the month");
  });
  it("computes the end of a COUNT-limited series", () => {
    const { row } = toEventRow(by("pta@fixture.test"));
    expect(row.recurrence_end).toBe("2027-06-02T01:00:00.000Z"); // 6th first-Tuesday = Jun 1, 20:00 CDT (UTC-5)
  });
  it("rejects non-calendars", () => {
    expect(() => parseIcs("<html>nope</html>", "UTC")).toThrow(/VCALENDAR/);
  });
  it("low-level helpers", () => {
    expect(unfold("A:1\r\n 2\r\nB:3")).toEqual(["A:12", "B:3"]);
    expect(parseLine('ATTENDEE;CN="Doe; Jane":mailto:j@x.test')).toEqual({ name: "ATTENDEE", params: { CN: "Doe; Jane" }, value: "mailto:j@x.test" });
    expect(parseDuration("P1DT2H30M")).toBe(((24 + 2) * 60 + 30) * 60_000);
    expect(parseDuration("-PT15M")).toBe(-15 * 60_000);
  });
});

describe("feed URL validation (SSRF guard)", () => {
  it("accepts https and converts webcal", () => {
    expect(validateFeedUrl("webcal://example.test/cal.ics").toString()).toBe("https://example.test/cal.ics");
  });
  it.each(["http://localhost/x", "https://127.0.0.1/x", "https://10.0.0.5/x", "https://192.168.1.2/x", "https://169.254.169.254/latest", "file:///etc/passwd", "ftp://example.test/x", "https://[::1]/x"])("rejects %s", (u) => {
    expect(() => validateFeedUrl(u)).toThrow();
  });
});
