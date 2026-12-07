/**
 * Pure reminder planning: which notifications are due now, for whom. Deduplicated by
 * a deterministic key so repeated worker ticks (or two workers) never double-notify.
 * Privacy: reminders for private events/calendars go only to their owner and are
 * marked sensitive; adults-only calendars never produce reminders visible to children.
 */
import type { CalendarRow, DisplayOccurrence } from "@/lib/calendar/occurrences";
import { fmtTime, localDateKey } from "@/lib/format";

export interface PlannedReminder {
  dedupeKey: string;
  memberId: string | null;
  sensitive: boolean;
  title: string;
  body: string;
  link: string;
  fireAt: Date;
}

export interface MemberLite { id: string; role: string; kind: string }
const ADULT = new Set(["owner", "admin", "adult"]);

export function minutesLabel(m: number): string {
  if (m === 0) return "now";
  if (m % 1440 === 0) return `in ${m / 1440} day${m === 1440 ? "" : "s"}`;
  if (m % 60 === 0) return `in ${m / 60} hour${m === 60 ? "" : "s"}`;
  return `in ${m} minutes`;
}

export function planReminders(
  occurrences: DisplayOccurrence[],
  calendars: CalendarRow[],
  members: MemberLite[],
  now: Date,
  lookbackMs: number,
  tz: string,
  clock24h = false,
): PlannedReminder[] {
  const formatWhen = (o: DisplayOccurrence) => (o.allDay ? "All day" : fmtTime(o.start, tz, clock24h));
  const cals = new Map(calendars.map((c) => [c.id, c]));
  const byId = new Map(members.map((m) => [m.id, m]));
  const out: PlannedReminder[] = [];
  for (const o of occurrences) {
    if (!o.reminders.length) continue;
    const cal = cals.get(o.calendarId);
    if (!cal) continue;
    const start = new Date(o.start);
    // Audience
    let targets: (string | null)[];
    let sensitive = false;
    if (cal.visibility === "private") {
      targets = cal.owner_member_id ? [cal.owner_member_id] : [];
      sensitive = true;
    } else if (o.visibility === "private") {
      targets = o.createdBy ? [o.createdBy] : [];
      sensitive = true;
    } else {
      const attendees = o.memberIds.filter((id) => byId.get(id)?.kind === "person");
      if (cal.visibility === "adults") {
        const adults = attendees.filter((id) => ADULT.has(byId.get(id)?.role ?? ""));
        targets = adults.length ? adults : [null];
        sensitive = true;
      } else {
        targets = attendees.length ? attendees : [null];
      }
    }
    for (const minutes of new Set(o.reminders)) {
      const fireAt = new Date(start.getTime() - minutes * 60_000);
      if (fireAt > now || now.getTime() - fireAt.getTime() > lookbackMs) continue;
      if (start.getTime() + 60 * 60_000 < now.getTime() && !o.allDay) continue; // long past
      for (const memberId of targets) {
        out.push({
          dedupeKey: `rem:${o.eventId}:${o.originalStart}:${minutes}:${memberId ?? "all"}`,
          memberId,
          sensitive,
          title: o.title,
          body: `${minutesLabel(minutes) === "now" ? "Starting now" : `Starts ${minutesLabel(minutes)}`} · ${formatWhen(o)}${o.location ? ` · ${o.location}` : ""}`,
          link: `/calendar?date=${o.allDay && o.startDate ? o.startDate : localDateKey(o.start, tz)}`,
          fireAt,
        });
      }
    }
  }
  return out;
}
