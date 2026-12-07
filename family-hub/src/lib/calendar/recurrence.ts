/**
 * Deterministic recurrence engine (RFC 5545 RRULE subset).
 *
 * Supported: FREQ=DAILY|WEEKLY|MONTHLY|YEARLY, INTERVAL, COUNT, UNTIL, BYDAY (with
 * ordinals for MONTHLY/YEARLY, e.g. 2TU, -1FR), BYMONTHDAY (incl. negative), BYMONTH, WKST.
 *
 * Semantics:
 *  - Timed events recur on WALL-CLOCK time in the event's IANA time zone, so a 9:00
 *    event stays at 9:00 across daylight-saving changes. A wall time that does not
 *    exist (spring-forward gap) resolves forward, matching RFC 5545 §3.3.5.
 *  - All-day events recur on plain calendar dates (no time zone math at all).
 *  - Invalid dates are skipped, never clamped (Jan 31 monthly skips Feb; Feb 29
 *    yearly occurs only in leap years), per RFC 5545.
 *  - COUNT counts from DTSTART, including occurrences before the query window.
 */
import { TZDate } from "@date-fns/tz";

export type Freq = "DAILY" | "WEEKLY" | "MONTHLY" | "YEARLY";
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6; // 0 = Sunday
export interface ByDay {
  weekday: Weekday;
  ordinal?: number; // 1..5 or -1..-5 (MONTHLY/YEARLY only)
}
export interface RRule {
  freq: Freq;
  interval: number;
  count?: number;
  until?: Date; // inclusive instant
  byDay?: ByDay[];
  byMonthDay?: number[];
  byMonth?: number[]; // 1..12
  wkst?: Weekday;
}

const DAY_CODES = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"] as const;
const MAX_ITERATIONS = 20000;

export class RRuleError extends Error {}

export function parseRRule(input: string): RRule {
  const text = input.trim().replace(/^RRULE:/i, "");
  const parts = new Map<string, string>();
  for (const seg of text.split(";")) {
    if (!seg) continue;
    const [k, v] = seg.split("=");
    if (!k || v === undefined) throw new RRuleError(`Malformed RRULE segment: ${seg}`);
    parts.set(k.toUpperCase(), v.toUpperCase());
  }
  const freq = parts.get("FREQ");
  if (freq !== "DAILY" && freq !== "WEEKLY" && freq !== "MONTHLY" && freq !== "YEARLY") {
    throw new RRuleError(`Unsupported FREQ: ${freq ?? "(missing)"}`);
  }
  const rule: RRule = { freq, interval: 1 };
  for (const [k, v] of parts) {
    switch (k) {
      case "FREQ":
        break;
      case "INTERVAL": {
        const n = Number(v);
        if (!Number.isInteger(n) || n < 1 || n > 1000) throw new RRuleError("INTERVAL must be 1..1000");
        rule.interval = n;
        break;
      }
      case "COUNT": {
        const n = Number(v);
        if (!Number.isInteger(n) || n < 1 || n > 5000) throw new RRuleError("COUNT must be 1..5000");
        rule.count = n;
        break;
      }
      case "UNTIL":
        rule.until = parseUntil(v);
        break;
      case "BYDAY":
        rule.byDay = v.split(",").map(parseByDay);
        break;
      case "BYMONTHDAY":
        rule.byMonthDay = v.split(",").map((x) => {
          const n = Number(x);
          if (!Number.isInteger(n) || n === 0 || n < -31 || n > 31) throw new RRuleError(`Bad BYMONTHDAY ${x}`);
          return n;
        });
        break;
      case "BYMONTH":
        rule.byMonth = v.split(",").map((x) => {
          const n = Number(x);
          if (!Number.isInteger(n) || n < 1 || n > 12) throw new RRuleError(`Bad BYMONTH ${x}`);
          return n;
        });
        break;
      case "WKST": {
        const i = DAY_CODES.indexOf(v as (typeof DAY_CODES)[number]);
        if (i < 0) throw new RRuleError(`Bad WKST ${v}`);
        rule.wkst = i as Weekday;
        break;
      }
      default:
        throw new RRuleError(`Unsupported RRULE part: ${k}`);
    }
  }
  if (rule.count && rule.until) throw new RRuleError("COUNT and UNTIL cannot both be set");
  if (rule.byDay?.some((d) => d.ordinal) && (rule.freq === "DAILY" || rule.freq === "WEEKLY")) {
    throw new RRuleError("Ordinal BYDAY is only valid for MONTHLY/YEARLY");
  }
  return rule;
}

function parseByDay(x: string): ByDay {
  const m = /^([+-]?\d{1,2})?(SU|MO|TU|WE|TH|FR|SA)$/.exec(x);
  if (!m) throw new RRuleError(`Bad BYDAY ${x}`);
  const weekday = DAY_CODES.indexOf(m[2] as (typeof DAY_CODES)[number]) as Weekday;
  if (m[1]) {
    const ordinal = Number(m[1]);
    if (ordinal === 0 || Math.abs(ordinal) > 5) throw new RRuleError(`Bad BYDAY ordinal ${x}`);
    return { weekday, ordinal };
  }
  return { weekday };
}

function parseUntil(v: string): Date {
  // 20270531 or 20270531T235959Z (floating local times are treated as UTC).
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})Z?)?$/.exec(v);
  if (!m) throw new RRuleError(`Bad UNTIL ${v}`);
  const [, y, mo, d, h, mi, s] = m;
  if (h === undefined) return new Date(Date.UTC(+y!, +mo! - 1, +d!, 23, 59, 59));
  return new Date(Date.UTC(+y!, +mo! - 1, +d!, +h!, +mi!, +s!));
}

export function formatRRule(rule: RRule): string {
  const out = [`FREQ=${rule.freq}`];
  if (rule.interval !== 1) out.push(`INTERVAL=${rule.interval}`);
  if (rule.byDay?.length) out.push(`BYDAY=${rule.byDay.map((d) => `${d.ordinal ?? ""}${DAY_CODES[d.weekday]}`).join(",")}`);
  if (rule.byMonthDay?.length) out.push(`BYMONTHDAY=${rule.byMonthDay.join(",")}`);
  if (rule.byMonth?.length) out.push(`BYMONTH=${rule.byMonth.join(",")}`);
  if (rule.wkst !== undefined) out.push(`WKST=${DAY_CODES[rule.wkst]}`);
  if (rule.count) out.push(`COUNT=${rule.count}`);
  if (rule.until) out.push(`UNTIL=${rule.until.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "")}`);
  return out.join(";");
}

// ---------------------------------------------------------------------------
// Plain calendar-date arithmetic (no time zones)
// ---------------------------------------------------------------------------
export interface YMD {
  y: number;
  m: number; // 1..12
  d: number;
}
const dayNumber = (x: YMD) => Math.floor(Date.UTC(x.y, x.m - 1, x.d) / 86400000);
const fromDayNumber = (n: number): YMD => {
  const dt = new Date(n * 86400000);
  return { y: dt.getUTCFullYear(), m: dt.getUTCMonth() + 1, d: dt.getUTCDate() };
};
export const daysInMonth = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const weekdayOf = (x: YMD) => new Date(Date.UTC(x.y, x.m - 1, x.d)).getUTCDay() as Weekday;
export const addDays = (x: YMD, n: number) => fromDayNumber(dayNumber(x) + n);
export const compareYMD = (a: YMD, b: YMD) => dayNumber(a) - dayNumber(b);
export const ymdToString = (x: YMD) => `${x.y}-${String(x.m).padStart(2, "0")}-${String(x.d).padStart(2, "0")}`;
export function parseYMD(s: string): YMD {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) throw new RRuleError(`Bad date ${s}`);
  return { y: +m[1]!, m: +m[2]!, d: +m[3]! };
}

function nthWeekdayOfMonth(y: number, m: number, weekday: Weekday, ordinal: number): YMD | null {
  const dim = daysInMonth(y, m);
  if (ordinal > 0) {
    const first = weekdayOf({ y, m, d: 1 });
    const d = 1 + ((weekday - first + 7) % 7) + (ordinal - 1) * 7;
    return d <= dim ? { y, m, d } : null;
  }
  const last = weekdayOf({ y, m, d: dim });
  const d = dim - ((last - weekday + 7) % 7) + (ordinal + 1) * 7;
  return d >= 1 ? { y, m, d } : null;
}

/** Candidate dates for one period, sorted ascending. */
function datesInMonth(rule: RRule, y: number, m: number, anchor: YMD): YMD[] {
  const dim = daysInMonth(y, m);
  const out: YMD[] = [];
  if (rule.byDay?.length) {
    for (const bd of rule.byDay) {
      if (bd.ordinal) {
        const x = nthWeekdayOfMonth(y, m, bd.weekday, bd.ordinal);
        if (x) out.push(x);
      } else {
        for (let d = 1; d <= dim; d++) if (weekdayOf({ y, m, d }) === bd.weekday) out.push({ y, m, d });
      }
    }
    if (rule.byMonthDay?.length) {
      const allowed = new Set(rule.byMonthDay.map((n) => (n > 0 ? n : dim + n + 1)));
      return dedupeSort(out.filter((x) => allowed.has(x.d)));
    }
  } else if (rule.byMonthDay?.length) {
    for (const n of rule.byMonthDay) {
      const d = n > 0 ? n : dim + n + 1;
      if (d >= 1 && d <= dim) out.push({ y, m, d });
    }
  } else if (anchor.d <= dim) {
    out.push({ y, m, d: anchor.d });
  }
  return dedupeSort(out);
}

function dedupeSort(list: YMD[]): YMD[] {
  const seen = new Map<number, YMD>();
  for (const x of list) seen.set(dayNumber(x), x);
  return [...seen.entries()].sort((a, b) => a[0] - b[0]).map(([, v]) => v);
}

/**
 * Generates occurrence DATES (in the event's local calendar) in order, starting at
 * the anchor date, honouring COUNT. The caller converts to instants and applies UNTIL.
 */
export function* occurrenceDates(rule: RRule, anchor: YMD): Generator<YMD> {
  let produced = 0;
  let iterations = 0;
  const startN = dayNumber(anchor);
  const emit = function* (dates: YMD[]) {
    for (const x of dates) {
      if (dayNumber(x) < startN) continue;
      produced++;
      yield x;
      if (rule.count && produced >= rule.count) return true;
    }
    return false;
  };

  if (rule.freq === "DAILY") {
    for (let k = 0; ; k++) {
      if (++iterations > MAX_ITERATIONS) return;
      const x = addDays(anchor, k * rule.interval);
      if (rule.byMonth && !rule.byMonth.includes(x.m)) continue;
      if (rule.byDay && !rule.byDay.some((b) => b.weekday === weekdayOf(x))) continue;
      if (rule.byMonthDay && !rule.byMonthDay.some((n) => (n > 0 ? n : daysInMonth(x.y, x.m) + n + 1) === x.d)) continue;
      if (yield* emit([x])) return;
    }
  }
  if (rule.freq === "WEEKLY") {
    const wkst = rule.wkst ?? 1;
    const weekStart = addDays(anchor, -((weekdayOf(anchor) - wkst + 7) % 7));
    const days = rule.byDay?.length ? rule.byDay.map((b) => b.weekday) : [weekdayOf(anchor)];
    for (let k = 0; ; k++) {
      if (++iterations > MAX_ITERATIONS) return;
      const ws = addDays(weekStart, k * 7 * rule.interval);
      const dates = days.map((wd) => addDays(ws, (wd - wkst + 7) % 7)).filter((x) => !rule.byMonth || rule.byMonth.includes(x.m));
      if (yield* emit(dedupeSort(dates))) return;
    }
  }
  if (rule.freq === "MONTHLY") {
    for (let k = 0; ; k++) {
      if (++iterations > MAX_ITERATIONS) return;
      const idx = anchor.y * 12 + (anchor.m - 1) + k * rule.interval;
      const y = Math.floor(idx / 12);
      const m = (idx % 12) + 1;
      if (rule.byMonth && !rule.byMonth.includes(m)) continue;
      if (yield* emit(datesInMonth(rule, y, m, anchor))) return;
    }
  }
  if (rule.freq === "YEARLY") {
    const months = rule.byMonth?.length ? [...rule.byMonth].sort((a, b) => a - b) : [anchor.m];
    for (let k = 0; ; k++) {
      if (++iterations > MAX_ITERATIONS) return;
      const y = anchor.y + k * rule.interval;
      const dates: YMD[] = [];
      for (const m of months) {
        if (rule.byDay?.length || rule.byMonthDay?.length) dates.push(...datesInMonth(rule, y, m, anchor));
        else if (anchor.d <= daysInMonth(y, m)) dates.push({ y, m, d: anchor.d });
      }
      if (yield* emit(dedupeSort(dates))) return;
    }
  }
}

// ---------------------------------------------------------------------------
// Time zone helpers
// ---------------------------------------------------------------------------
export interface LocalParts extends YMD {
  hh: number;
  mm: number;
  ss: number;
}
export function localParts(instant: Date, timeZone: string): LocalParts {
  const t = new TZDate(instant.getTime(), timeZone);
  return { y: t.getFullYear(), m: t.getMonth() + 1, d: t.getDate(), hh: t.getHours(), mm: t.getMinutes(), ss: t.getSeconds() };
}
/** Wall-clock time in `timeZone` → instant. Non-existent times resolve forward. */
export function zonedToInstant(p: LocalParts, timeZone: string): Date {
  return new Date(new TZDate(p.y, p.m - 1, p.d, p.hh, p.mm, p.ss, timeZone).getTime());
}
export function startOfLocalDay(x: YMD, timeZone: string): Date {
  return zonedToInstant({ ...x, hh: 0, mm: 0, ss: 0 }, timeZone);
}
export function isValidTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// Expansion
// ---------------------------------------------------------------------------
export interface RecurringSource {
  startsAt: Date;
  endsAt: Date;
  timezone: string;
  allDay: boolean;
  startDate?: string | null; // all-day authoritative dates (end exclusive)
  endDate?: string | null;
  rrule?: string | null;
}
export interface Occurrence {
  /** Original (unmodified) start of this occurrence — the key for exceptions. */
  originalStart: Date;
  start: Date;
  end: Date;
  /** All-day occurrences: local date range (end exclusive). */
  startDate?: string;
  endDate?: string;
}

/**
 * Expands occurrences overlapping [windowStart, windowEnd).
 * `cancelled` holds originalStart epoch-ms values to skip (EXDATE / cancelled exceptions).
 */
export function expand(src: RecurringSource, windowStart: Date, windowEnd: Date, opts: { cancelled?: Set<number>; limit?: number } = {}): Occurrence[] {
  const limit = opts.limit ?? 2000;
  const out: Occurrence[] = [];
  const cancelled = opts.cancelled ?? new Set<number>();

  if (src.allDay) {
    const sd = parseYMD(src.startDate ?? ymdToString(localParts(src.startsAt, src.timezone)));
    const ed = parseYMD(src.endDate ?? ymdToString(addDays(sd, 1)));
    const spanDays = Math.max(1, compareYMD(ed, sd));
    const make = (d: YMD): Occurrence => {
      const start = startOfLocalDay(d, src.timezone);
      const endYmd = addDays(d, spanDays);
      return { originalStart: start, start, end: startOfLocalDay(endYmd, src.timezone), startDate: ymdToString(d), endDate: ymdToString(endYmd) };
    };
    if (!src.rrule) {
      const o = make(sd);
      return o.start < windowEnd && o.end > windowStart ? [o] : [];
    }
    const rule = parseRRule(src.rrule);
    for (const d of occurrenceDates(rule, sd)) {
      const o = make(d);
      if (rule.until && o.start > rule.until) break;
      if (o.start >= windowEnd) break;
      if (o.end > windowStart && !cancelled.has(o.originalStart.getTime())) out.push(o);
      if (out.length >= limit) break;
    }
    return out;
  }

  const duration = src.endsAt.getTime() - src.startsAt.getTime();
  if (!src.rrule) {
    return src.startsAt < windowEnd && src.endsAt > windowStart
      ? [{ originalStart: src.startsAt, start: src.startsAt, end: src.endsAt }]
      : [];
  }
  const rule = parseRRule(src.rrule);
  const lp = localParts(src.startsAt, src.timezone);
  for (const d of occurrenceDates(rule, lp)) {
    const start = zonedToInstant({ ...d, hh: lp.hh, mm: lp.mm, ss: lp.ss }, src.timezone);
    if (rule.until && start > rule.until) break;
    if (start >= windowEnd) break;
    const end = new Date(start.getTime() + duration);
    if (end > windowStart && !cancelled.has(start.getTime())) out.push({ originalStart: start, start, end });
    if (out.length >= limit) break;
  }
  return out;
}

/** Last instant any occurrence can end (null = unbounded). Stored as recurrence_end for range queries. */
export function computeRecurrenceEnd(src: RecurringSource): Date | null {
  if (!src.rrule) return src.endsAt;
  const rule = parseRRule(src.rrule);
  if (!rule.count && !rule.until) return null;
  const far = new Date(Date.UTC(9999, 0, 1));
  const occ = expand(src, new Date(0), rule.until ? new Date(rule.until.getTime() + 1) : far, { limit: 5000 });
  const last = occ.at(-1);
  return last ? last.end : src.endsAt;
}

/** Human-readable summary for UI ("Every 2 weeks on Tue, Thu until May 31, 2027"). */
export function describeRRule(rrule: string, locale = "en-US"): string {
  let rule: RRule;
  try {
    rule = parseRRule(rrule);
  } catch {
    return "Custom repeat";
  }
  const names = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const ord = (n: number) => (n === -1 ? "last" : ["", "1st", "2nd", "3rd", "4th", "5th"][n] ?? `${n}th`);
  const unit = { DAILY: "day", WEEKLY: "week", MONTHLY: "month", YEARLY: "year" }[rule.freq];
  let s = rule.interval === 1 ? `Every ${unit}` : `Every ${rule.interval} ${unit}s`;
  if (rule.freq === "DAILY" && rule.interval === 1) s = "Daily";
  if (rule.freq === "WEEKLY" && rule.interval === 1) s = "Weekly";
  if (rule.freq === "MONTHLY" && rule.interval === 1) s = "Monthly";
  if (rule.freq === "YEARLY" && rule.interval === 1) s = "Yearly";
  if (rule.byDay?.length) s += ` on ${rule.byDay.map((d) => (d.ordinal ? `the ${ord(d.ordinal)} ${names[d.weekday]}` : names[d.weekday])).join(", ")}`;
  if (rule.byMonthDay?.length) s += ` on day ${rule.byMonthDay.join(", ")}`;
  if (rule.count) s += `, ${rule.count} times`;
  if (rule.until) s += ` until ${rule.until.toLocaleDateString(locale, { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" })}`;
  return s;
}
