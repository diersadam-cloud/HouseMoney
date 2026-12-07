/**
 * Provider-neutral representation of an event pulled from an external calendar
 * (ICS feed, Google Calendar). Converted to Family Hub rows by applyExternalEvents.
 */
import { computeRecurrenceEnd, formatRRule, parseRRule, parseYMD, addDays, startOfLocalDay, ymdToString } from "@/lib/calendar/recurrence";

export interface ExternalEvent {
  uid: string;
  etag?: string | null;
  updated?: string | null; // ISO
  cancelled: boolean;
  title: string;
  description?: string | null;
  location?: string | null;
  allDay: boolean;
  start?: string; // ISO instant (timed)
  end?: string;
  startDate?: string; // YYYY-MM-DD (all-day, end exclusive)
  endDate?: string;
  timezone: string;
  rrule?: string | null;
  exdates?: string[]; // ISO instants of cancelled occurrences (original starts)
  /** Set when this item overrides one occurrence of the series `uid` (its original start). */
  recurrenceId?: string | null;
}

export interface EventRowInput {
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
  recurrence_end: string | null;
}

const clip = (s: string | null | undefined, n: number) => (s ? s.slice(0, n) : null);

/**
 * Normalizes an external event to row fields. Returns `unsupportedRule: true` when the
 * recurrence rule uses features Family Hub can't expand; such series are stored as their
 * first occurrence only and reported in the sync run (never silently dropped).
 */
export function toEventRow(e: ExternalEvent): { row: EventRowInput; unsupportedRule: boolean } {
  let unsupportedRule = false;
  let rrule: string | null = null;
  if (e.rrule) {
    try { rrule = formatRRule(parseRRule(e.rrule)); } catch { unsupportedRule = true; }
  }
  let starts: Date, ends: Date;
  let startDate: string | null = null, endDate: string | null = null;
  if (e.allDay) {
    const sd = parseYMD(e.startDate!);
    let ed = e.endDate ? parseYMD(e.endDate) : addDays(sd, 1);
    if (ymdToString(ed) <= ymdToString(sd)) ed = addDays(sd, 1);
    startDate = ymdToString(sd);
    endDate = ymdToString(ed);
    starts = startOfLocalDay(sd, e.timezone);
    ends = startOfLocalDay(ed, e.timezone);
  } else {
    starts = new Date(e.start!);
    ends = e.end ? new Date(e.end) : new Date(starts.getTime());
    if (ends < starts) ends = new Date(starts.getTime());
  }
  const recurrenceEnd = computeRecurrenceEnd({ startsAt: starts, endsAt: ends, timezone: e.timezone, allDay: e.allDay, startDate, endDate, rrule });
  return {
    unsupportedRule,
    row: {
      title: clip(e.title.trim() || "(No title)", 200)!,
      description: clip(e.description, 8000),
      location: clip(e.location, 500),
      all_day: e.allDay,
      starts_at: starts.toISOString(),
      ends_at: ends.toISOString(),
      start_date: startDate,
      end_date: endDate,
      timezone: e.timezone,
      rrule,
      recurrence_end: recurrenceEnd ? recurrenceEnd.toISOString() : null,
    },
  };
}
