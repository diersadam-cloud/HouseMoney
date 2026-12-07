/**
 * Assembles displayable occurrences from event rows + exceptions (pure; tested).
 */
import { expand, type Occurrence } from "./recurrence";
import type { BusyItem } from "./conflicts";

export interface EventRow {
  id: string;
  calendar_id: string;
  title: string;
  description: string | null;
  location: string | null;
  category: string | null;
  color: string | null;
  all_day: boolean;
  starts_at: string;
  ends_at: string;
  start_date: string | null;
  end_date: string | null;
  timezone: string;
  rrule: string | null;
  visibility: string;
  travel_minutes_before: number;
  travel_minutes_after: number;
  version: number;
  created_by_member: string | null;
}
export interface ExceptionRow {
  event_id: string;
  original_start: string;
  cancelled: boolean;
  title: string | null;
  description: string | null;
  location: string | null;
  starts_at: string | null;
  ends_at: string | null;
}
export interface CalendarRow {
  id: string;
  name: string;
  color: string;
  kind: string;
  read_only: boolean;
  source: string;
  visibility: string;
  owner_member_id: string | null;
  show_on_dashboard: boolean;
}

export interface DisplayOccurrence {
  key: string; // eventId|originalStartISO
  eventId: string;
  calendarId: string;
  calendarName: string;
  color: string;
  title: string;
  description: string | null;
  location: string | null;
  allDay: boolean;
  start: string;
  end: string;
  startDate?: string;
  endDate?: string;
  originalStart: string;
  recurring: boolean;
  rrule: string | null;
  isException: boolean;
  memberIds: string[];
  readOnly: boolean;
  visibility: string;
  version: number;
  travelBefore: number;
  travelAfter: number;
  timezone: string;
  category: string | null;
  reminders: number[];
  createdBy: string | null;
}

export function buildOccurrences(
  events: EventRow[],
  exceptions: ExceptionRow[],
  calendars: CalendarRow[],
  membersByEvent: Map<string, string[]>,
  from: Date,
  to: Date,
  remindersByEvent: Map<string, number[]> = new Map(),
): DisplayOccurrence[] {
  const calById = new Map(calendars.map((c) => [c.id, c]));
  const exByEvent = new Map<string, ExceptionRow[]>();
  for (const x of exceptions) exByEvent.set(x.event_id, [...(exByEvent.get(x.event_id) ?? []), x]);
  const out: DisplayOccurrence[] = [];

  for (const ev of events) {
    const cal = calById.get(ev.calendar_id);
    if (!cal) continue;
    const exs = exByEvent.get(ev.id) ?? [];
    const exByStart = new Map(exs.map((x) => [new Date(x.original_start).getTime(), x]));
    // Expand with a margin so occurrences moved INTO the window are still found.
    const margin = 31 * 86400_000;
    let occ: Occurrence[];
    try {
      occ = expand(
        { startsAt: new Date(ev.starts_at), endsAt: new Date(ev.ends_at), timezone: ev.timezone, allDay: ev.all_day, startDate: ev.start_date, endDate: ev.end_date, rrule: ev.rrule },
        new Date(from.getTime() - margin),
        new Date(to.getTime() + margin),
      );
    } catch {
      occ = [{ originalStart: new Date(ev.starts_at), start: new Date(ev.starts_at), end: new Date(ev.ends_at) }];
    }
    for (const o of occ) {
      const x = exByStart.get(o.originalStart.getTime());
      if (x?.cancelled) continue;
      const start = x?.starts_at ? new Date(x.starts_at) : o.start;
      const end = x?.ends_at ? new Date(x.ends_at) : o.end;
      if (!(start < to && end > from)) continue;
      out.push({
        key: `${ev.id}|${o.originalStart.toISOString()}`,
        eventId: ev.id,
        calendarId: cal.id,
        calendarName: cal.name,
        color: ev.color ?? cal.color,
        title: x?.title ?? ev.title,
        description: x?.description ?? ev.description,
        location: x?.location ?? ev.location,
        allDay: ev.all_day,
        start: start.toISOString(),
        end: end.toISOString(),
        startDate: x?.starts_at ? undefined : o.startDate,
        endDate: x?.starts_at ? undefined : o.endDate,
        originalStart: o.originalStart.toISOString(),
        recurring: Boolean(ev.rrule),
        rrule: ev.rrule,
        isException: Boolean(x),
        memberIds: membersByEvent.get(ev.id) ?? [],
        readOnly: cal.read_only,
        visibility: ev.visibility,
        version: ev.version,
        travelBefore: ev.travel_minutes_before,
        travelAfter: ev.travel_minutes_after,
        timezone: ev.timezone,
        category: ev.category,
        reminders: remindersByEvent.get(ev.id) ?? [],
        createdBy: ev.created_by_member,
      });
    }
  }
  return out.sort((a, b) => (a.allDay === b.allDay ? a.start.localeCompare(b.start) : a.allDay ? -1 : 1));
}

export const toBusy = (o: DisplayOccurrence): BusyItem => ({
  id: o.key,
  title: o.title,
  start: new Date(o.start),
  end: new Date(o.end),
  memberIds: o.memberIds,
  allDay: o.allDay,
  travelBefore: o.travelBefore,
  travelAfter: o.travelAfter,
});
