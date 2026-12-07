/**
 * Minimal RFC 5545 parser for subscribing to read-only ICS feeds (school, sports,
 * holidays). Handles line folding, text escaping, TZID / UTC / floating times,
 * all-day dates, RRULE, EXDATE, RECURRENCE-ID overrides and STATUS:CANCELLED.
 * VTIMEZONE blocks are ignored: TZIDs must be IANA names (most feeds use them);
 * other TZIDs fall back to the household time zone and are counted as warnings.
 */
import { isValidTimeZone, zonedToInstant } from "@/lib/calendar/recurrence";
import type { ExternalEvent } from "./external-event";

interface Prop { name: string; params: Record<string, string>; value: string }

export function unfold(text: string): string[] {
  return text.replace(/\r\n|\r/g, "\n").replace(/\n[ \t]/g, "").split("\n").filter((l) => l.length > 0);
}

export function parseLine(line: string): Prop | null {
  // name *(;param=value) : value   — params may be quoted and contain ':' or ';'
  let i = 0, inQuote = false;
  for (; i < line.length; i++) {
    const c = line[i];
    if (c === '"') inQuote = !inQuote;
    else if (c === ":" && !inQuote) break;
  }
  if (i >= line.length) return null;
  const head = line.slice(0, i);
  const value = line.slice(i + 1);
  const segs: string[] = [];
  let cur = "";
  inQuote = false;
  for (const c of head) {
    if (c === '"') inQuote = !inQuote;
    if (c === ";" && !inQuote) { segs.push(cur); cur = ""; } else cur += c;
  }
  segs.push(cur);
  const params: Record<string, string> = {};
  for (const s of segs.slice(1)) {
    const eq = s.indexOf("=");
    if (eq > 0) params[s.slice(0, eq).toUpperCase()] = s.slice(eq + 1).replace(/^"|"$/g, "");
  }
  return { name: segs[0]!.toUpperCase(), params, value };
}

export const unescapeText = (v: string) => v.replace(/\\([\;,nN])/g, (_, c: string) => (c === "n" || c === "N" ? "\n" : c));

export interface IcsDate { allDay: boolean; instant?: string; date?: string; tz: string; tzFallback: boolean }

export function parseIcsDate(p: Prop, defaultTz: string): IcsDate {
  const v = p.value.trim();
  const tzid = p.params.TZID;
  if (p.params.VALUE === "DATE" || /^\d{8}$/.test(v)) {
    return { allDay: true, date: `${v.slice(0, 4)}-${v.slice(4, 6)}-${v.slice(6, 8)}`, tz: tzid && isValidTimeZone(tzid) ? tzid : defaultTz, tzFallback: false };
  }
  const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z?)$/.exec(v);
  if (!m) throw new Error(`Bad date-time ${v}`);
  const [, y, mo, d, hh, mm, ss, z] = m;
  const parts = { y: +y!, m: +mo!, d: +d!, hh: +hh!, mm: +mm!, ss: +ss! };
  if (z) return { allDay: false, instant: new Date(Date.UTC(parts.y, parts.m - 1, parts.d, parts.hh, parts.mm, parts.ss)).toISOString(), tz: tzid && isValidTimeZone(tzid) ? tzid : defaultTz, tzFallback: false };
  const valid = Boolean(tzid && isValidTimeZone(tzid));
  const tz = valid ? tzid! : defaultTz;
  return { allDay: false, instant: zonedToInstant(parts, tz).toISOString(), tz, tzFallback: Boolean(tzid) && !valid };
}

export interface IcsParseResult { events: ExternalEvent[]; calendarName: string | null; warnings: string[] }

export function parseIcs(text: string, defaultTz: string): IcsParseResult {
  const lines = unfold(text);
  if (!lines.some((l) => l.toUpperCase().startsWith("BEGIN:VCALENDAR"))) throw new Error("Not an iCalendar file (missing BEGIN:VCALENDAR)");
  const events: ExternalEvent[] = [];
  const warnings = new Set<string>();
  let calendarName: string | null = null;
  let cur: Prop[] | null = null;
  let depth = 0; // nested components inside VEVENT (VALARM)
  for (const line of lines) {
    const p = parseLine(line);
    if (!p) continue;
    if (p.name === "BEGIN") {
      if (p.value.toUpperCase() === "VEVENT" && !cur) { cur = []; depth = 0; }
      else if (cur) depth++;
      continue;
    }
    if (p.name === "END") {
      if (cur && depth > 0) { depth--; continue; }
      if (cur && p.value.toUpperCase() === "VEVENT") {
        try {
          const e = toExternal(cur, defaultTz, warnings);
          if (e) events.push(e);
        } catch (err) {
          warnings.add(`Skipped an event: ${(err as Error).message}`);
        }
        cur = null;
      }
      continue;
    }
    if (cur) { if (depth === 0) cur.push(p); }
    else if (p.name === "X-WR-CALNAME") calendarName = unescapeText(p.value).slice(0, 80);
  }
  return { events, calendarName, warnings: [...warnings] };
}

function toExternal(props: Prop[], defaultTz: string, warnings: Set<string>): ExternalEvent | null {
  const get = (n: string) => props.find((p) => p.name === n);
  const uid = get("UID")?.value.trim();
  const dtstart = get("DTSTART");
  if (!uid || !dtstart) throw new Error("missing UID or DTSTART");
  const s = parseIcsDate(dtstart, defaultTz);
  if (s.tzFallback) warnings.add(`Unknown time zone "${dtstart.params.TZID}" — used the household time zone`);
  const dtend = get("DTEND");
  const duration = get("DURATION")?.value;
  let endInstant: string | undefined, endDate: string | undefined;
  if (dtend) {
    const e = parseIcsDate(dtend, defaultTz);
    endInstant = e.instant;
    endDate = e.date;
  } else if (duration && !s.allDay) {
    endInstant = new Date(new Date(s.instant!).getTime() + parseDuration(duration)).toISOString();
  } else if (duration && s.allDay) {
    const days = Math.max(1, Math.round(parseDuration(duration) / 86400_000));
    const d = new Date(`${s.date}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + days);
    endDate = d.toISOString().slice(0, 10);
  }
  const exdates: string[] = [];
  for (const p of props.filter((x) => x.name === "EXDATE")) {
    for (const v of p.value.split(",")) {
      try {
        const d = parseIcsDate({ ...p, value: v }, s.tz);
        exdates.push(d.instant ?? new Date(zonedToInstant({ y: +d.date!.slice(0, 4), m: +d.date!.slice(5, 7), d: +d.date!.slice(8, 10), hh: 0, mm: 0, ss: 0 }, s.tz)).toISOString());
      } catch { /* ignore malformed exdate */ }
    }
  }
  const rid = get("RECURRENCE-ID");
  let recurrenceId: string | null = null;
  if (rid) {
    const r = parseIcsDate(rid, s.tz);
    recurrenceId = r.instant ?? zonedToInstant({ y: +r.date!.slice(0, 4), m: +r.date!.slice(5, 7), d: +r.date!.slice(8, 10), hh: 0, mm: 0, ss: 0 }, s.tz).toISOString();
  }
  const updated = get("LAST-MODIFIED")?.value ?? get("DTSTAMP")?.value;
  return {
    uid: uid.slice(0, 900),
    updated: updated && /^\d{8}T\d{6}Z$/.test(updated) ? parseIcsDate({ name: "X", params: {}, value: updated }, "UTC").instant! : null,
    cancelled: get("STATUS")?.value.toUpperCase() === "CANCELLED",
    title: unescapeText(get("SUMMARY")?.value ?? "") || "(No title)",
    description: get("DESCRIPTION") ? unescapeText(get("DESCRIPTION")!.value) : null,
    location: get("LOCATION") ? unescapeText(get("LOCATION")!.value) : null,
    allDay: s.allDay,
    start: s.instant,
    end: endInstant,
    startDate: s.date,
    endDate,
    timezone: s.tz,
    rrule: get("RRULE")?.value ?? null,
    exdates,
    recurrenceId,
  };
}

/** ISO-8601 duration (P1DT2H30M, PT45M, P1W) → milliseconds. */
export function parseDuration(v: string): number {
  const m = /^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(v.trim());
  if (!m) return 0;
  const [, sign, w, d, h, mi, s] = m;
  const ms = (((+(w ?? 0) * 7 + +(d ?? 0)) * 24 + +(h ?? 0)) * 60 + +(mi ?? 0)) * 60_000 + +(s ?? 0) * 1000;
  return sign === "-" ? -ms : ms;
}
