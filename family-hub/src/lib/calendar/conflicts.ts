/**
 * Deterministic scheduling helpers (no AI): conflict detection and free-time search.
 */
import { localParts, zonedToInstant, addDays, type YMD } from "./recurrence";

export interface BusyItem {
  id: string;
  title?: string; // omitted for busy-only blocks the caller may not see
  start: Date;
  end: Date;
  memberIds: string[];
  allDay?: boolean;
  travelBefore?: number; // minutes
  travelAfter?: number;
}

export interface Conflict {
  a: BusyItem;
  b: BusyItem;
  memberIds: string[];
}

const withBuffers = (x: BusyItem) => ({
  s: x.start.getTime() - (x.travelBefore ?? 0) * 60_000,
  e: x.end.getTime() + (x.travelAfter ?? 0) * 60_000,
});

/**
 * Pairs of timed items that overlap (including travel buffers) AND share at least one
 * member. All-day items never conflict (they are context, not time blocks).
 */
export function findConflicts(items: BusyItem[]): Conflict[] {
  const timed = items.filter((x) => !x.allDay && x.memberIds.length > 0).map((x) => ({ x, ...withBuffers(x) })).sort((p, q) => p.s - q.s);
  const out: Conflict[] = [];
  for (let i = 0; i < timed.length; i++) {
    const p = timed[i]!;
    for (let j = i + 1; j < timed.length && timed[j]!.s < p.e; j++) {
      const q = timed[j]!;
      if (q.x.id === p.x.id) continue;
      const shared = p.x.memberIds.filter((m) => q.x.memberIds.includes(m));
      if (shared.length) out.push({ a: p.x, b: q.x, memberIds: shared });
    }
  }
  return out;
}

/** Conflicts a proposed item would create with existing items. */
export function conflictsFor(candidate: BusyItem, existing: BusyItem[]): Conflict[] {
  return findConflicts([candidate, ...existing.filter((e) => e.id !== candidate.id)]).filter((c) => c.a.id === candidate.id || c.b.id === candidate.id);
}

export interface FreeSlotQuery {
  memberIds: string[];
  from: Date;
  to: Date;
  durationMinutes: number;
  timeZone: string;
  dayStartHour?: number; // local, default 8
  dayEndHour?: number; // local, default 21
  stepMinutes?: number; // default 15
  maxResults?: number; // default 10
}

/** Earliest slots when every listed member is free, within daily local hours. */
export function findFreeSlots(busy: BusyItem[], q: FreeSlotQuery): { start: Date; end: Date }[] {
  const step = (q.stepMinutes ?? 15) * 60_000;
  const dur = q.durationMinutes * 60_000;
  const relevant = busy
    .filter((b) => !b.allDay && b.memberIds.some((m) => q.memberIds.includes(m)))
    .map(withBuffers)
    .sort((a, b) => a.s - b.s);
  const out: { start: Date; end: Date }[] = [];
  let day: YMD = localParts(q.from, q.timeZone);
  for (let guard = 0; guard < 400 && out.length < (q.maxResults ?? 10); guard++) {
    const dayStart = zonedToInstant({ ...day, hh: q.dayStartHour ?? 8, mm: 0, ss: 0 }, q.timeZone).getTime();
    const dayEnd = zonedToInstant({ ...day, hh: q.dayEndHour ?? 21, mm: 0, ss: 0 }, q.timeZone).getTime();
    if (dayStart >= q.to.getTime()) break;
    let t = Math.max(dayStart, Math.ceil(q.from.getTime() / step) * step);
    while (t + dur <= Math.min(dayEnd, q.to.getTime()) && out.length < (q.maxResults ?? 10)) {
      const clash = relevant.find((b) => b.s < t + dur && b.e > t);
      if (clash) {
        t = Math.ceil(clash.e / step) * step;
        continue;
      }
      out.push({ start: new Date(t), end: new Date(t + dur) });
      t += Math.max(dur, 60 * 60_000); // spread suggestions out
    }
    day = addDays(day, 1);
  }
  return out;
}
