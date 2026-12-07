/**
 * Pure mapping between Google Calendar API event resources and Family Hub shapes.
 * https://developers.google.com/calendar/api/v3/reference/events
 */
import type { ExternalEvent } from "../external-event";
import { isValidTimeZone, parseYMD, startOfLocalDay } from "@/lib/calendar/recurrence";

export interface GoogleEventTime { date?: string; dateTime?: string; timeZone?: string }
export interface GoogleEvent {
  id: string;
  etag?: string;
  status?: "confirmed" | "tentative" | "cancelled";
  updated?: string;
  summary?: string;
  description?: string;
  location?: string;
  start?: GoogleEventTime;
  end?: GoogleEventTime;
  recurrence?: string[];
  recurringEventId?: string;
  originalStartTime?: GoogleEventTime;
}

const tzOr = (tz: string | undefined, fallback: string) => (tz && isValidTimeZone(tz) ? tz : fallback);

/** Converts a Google event to the provider-neutral shape. `calendarTz` is the calendar's zone. */
export function googleToExternal(g: GoogleEvent, calendarTz: string): ExternalEvent {
  const allDay = Boolean(g.start?.date);
  const tz = tzOr(g.start?.timeZone, calendarTz);
  const rruleLine = g.recurrence?.find((r) => r.toUpperCase().startsWith("RRULE:"));
  const exdates: string[] = [];
  // EXDATE lines in Google recurrence arrays are rare (Google uses cancelled instances) but handled.
  for (const line of g.recurrence?.filter((r) => r.toUpperCase().startsWith("EXDATE")) ?? []) {
    const v = line.split(":")[1] ?? "";
    for (const x of v.split(",")) {
      const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/.exec(x);
      if (m) exdates.push(new Date(Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!, +m[4]!, +m[5]!, +m[6]!)).toISOString());
    }
  }
  const original = g.originalStartTime;
  const recurrenceId = g.recurringEventId && original
    ? original.dateTime ? new Date(original.dateTime).toISOString() : original.date ? startOfLocalDay(parseYMD(original.date), tz).toISOString() : null
    : null;
  return {
    uid: g.recurringEventId && recurrenceId ? g.recurringEventId : g.id,
    etag: g.etag ?? null,
    updated: g.updated ?? null,
    cancelled: g.status === "cancelled",
    title: g.summary ?? "(No title)",
    description: g.description ?? null,
    location: g.location ?? null,
    allDay,
    start: g.start?.dateTime ? new Date(g.start.dateTime).toISOString() : undefined,
    end: g.end?.dateTime ? new Date(g.end.dateTime).toISOString() : undefined,
    startDate: g.start?.date,
    endDate: g.end?.date,
    timezone: tz,
    rrule: rruleLine ? rruleLine.slice(6) : null,
    exdates,
    recurrenceId,
  };
}

export interface LocalEventForPush {
  title: string;
  description: string | null;
  location: string | null;
  all_day: boolean;
  starts_at: string;
  ends_at: string;
  start_date: string | null;
  end_date: string | null;
  timezone: string;
  rrule: string | null;
}

/** Family Hub event row → Google event body (insert/patch). */
export function localToGoogle(e: LocalEventForPush): Record<string, unknown> {
  const time = (instant: string, date: string | null) =>
    e.all_day ? { date, dateTime: null, timeZone: e.timezone } : { dateTime: new Date(instant).toISOString(), date: null, timeZone: e.timezone };
  return {
    summary: e.title,
    description: e.description ?? "",
    location: e.location ?? "",
    start: time(e.starts_at, e.start_date),
    end: time(e.ends_at, e.end_date),
    recurrence: e.rrule ? [`RRULE:${e.rrule}`] : [],
  };
}
