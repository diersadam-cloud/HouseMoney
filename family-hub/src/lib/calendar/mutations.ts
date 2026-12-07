import "server-only";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { addDays, computeRecurrenceEnd, expand, formatRRule, isValidTimeZone, parseRRule, parseYMD, startOfLocalDay, zonedToInstant } from "./recurrence";

type DB = SupabaseClient<Database>;

const localDateTime = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, "Use a valid date and time");
const localDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a valid date");
const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);

export const eventInputSchema = z
  .object({
    calendarId: z.uuid(),
    title: z.string().trim().min(1, "Add a title").max(200),
    description: z.string().trim().max(8000).optional().transform((v) => v || null),
    location: z.string().trim().max(500).optional().transform((v) => v || null),
    category: z.string().trim().max(40).optional().transform((v) => v || null),
    color: hex.optional().nullable(),
    allDay: z.boolean(),
    start: localDateTime.optional(),
    end: localDateTime.optional(),
    startDate: localDate.optional(),
    endDate: localDate.optional(), // inclusive in the form; stored exclusive
    timezone: z.string().refine(isValidTimeZone, "Unknown time zone"),
    rrule: z.string().trim().max(500).optional().nullable().transform((v) => v || null),
    memberIds: z.array(z.uuid()).max(50).default([]),
    visibility: z.enum(["default", "private"]).default("default"),
    travelBefore: z.coerce.number().int().min(0).max(720).default(0),
    travelAfter: z.coerce.number().int().min(0).max(720).default(0),
    reminders: z.array(z.coerce.number().int().min(0).max(40320)).max(5).default([]),
  })
  .superRefine((v, ctx) => {
    if (v.allDay) {
      if (!v.startDate || !v.endDate) ctx.addIssue({ code: "custom", message: "Choose the dates", path: ["startDate"] });
      else if (v.endDate < v.startDate) ctx.addIssue({ code: "custom", message: "End date is before the start", path: ["endDate"] });
    } else {
      if (!v.start || !v.end) ctx.addIssue({ code: "custom", message: "Choose a start and end time", path: ["start"] });
      else if (v.end < v.start) ctx.addIssue({ code: "custom", message: "End time is before the start", path: ["end"] });
    }
    if (v.rrule) {
      try {
        parseRRule(v.rrule);
      } catch (e) {
        ctx.addIssue({ code: "custom", message: (e as Error).message, path: ["rrule"] });
      }
    }
  });
export type EventInput = z.infer<typeof eventInputSchema>;

/** Converts validated form input into database columns (instants computed in the event's zone). */
export function toRow(v: EventInput) {
  let starts: Date, ends: Date, startDate: string | null = null, endDate: string | null = null;
  if (v.allDay) {
    const sd = parseYMD(v.startDate!);
    const edExclusive = addDays(parseYMD(v.endDate!), 1);
    starts = startOfLocalDay(sd, v.timezone);
    ends = startOfLocalDay(edExclusive, v.timezone);
    startDate = v.startDate!;
    endDate = `${edExclusive.y}-${String(edExclusive.m).padStart(2, "0")}-${String(edExclusive.d).padStart(2, "0")}`;
  } else {
    const p = (s: string) => {
      const [d, t] = s.split("T");
      const { y, m, d: dd } = parseYMD(d!);
      const [hh, mm] = t!.split(":").map(Number);
      return zonedToInstant({ y, m, d: dd, hh: hh!, mm: mm!, ss: 0 }, v.timezone);
    };
    starts = p(v.start!);
    ends = p(v.end!);
  }
  const rrule = v.rrule ? formatRRule(parseRRule(v.rrule)) : null;
  const recurrenceEnd = computeRecurrenceEnd({ startsAt: starts, endsAt: ends, timezone: v.timezone, allDay: v.allDay, startDate, endDate, rrule });
  return {
    calendar_id: v.calendarId,
    title: v.title,
    description: v.description,
    location: v.location,
    category: v.category,
    color: v.color ?? null,
    all_day: v.allDay,
    starts_at: starts.toISOString(),
    ends_at: ends.toISOString(),
    start_date: startDate,
    end_date: endDate,
    timezone: v.timezone,
    rrule,
    recurrence_end: recurrenceEnd?.toISOString() ?? null,
    visibility: v.visibility,
    travel_minutes_before: v.travelBefore,
    travel_minutes_after: v.travelAfter,
  };
}

export class MutationError extends Error {}

function fail(error: { message: string; code?: string } | null, fallback: string): never {
  if (error?.code === "42501" || /row-level security/.test(error?.message ?? "")) throw new MutationError("You don't have permission to change this calendar.");
  throw new MutationError(error?.message ?? fallback);
}

async function setChildren(supabase: DB, eventId: string, householdId: string, v: EventInput) {
  const { error: e1 } = await supabase.rpc("set_event_members", { p_event_id: eventId, p_member_ids: v.memberIds });
  if (e1) fail(e1, "Could not save who is attending");
  const { error: e2 } = await supabase.from("event_reminders").delete().eq("event_id", eventId);
  if (e2) fail(e2, "Could not save reminders");
  if (v.reminders.length) {
    const { error: e3 } = await supabase.from("event_reminders").insert([...new Set(v.reminders)].map((m) => ({ event_id: eventId, household_id: householdId, minutes_before: m })));
    if (e3) fail(e3, "Could not save reminders");
  }
}

export async function createEvent(supabase: DB, householdId: string, memberId: string | null, v: EventInput): Promise<string> {
  const { data, error } = await supabase
    .from("calendar_events")
    .insert({ ...toRow(v), household_id: householdId, created_by_member: memberId })
    .select("id")
    .single();
  if (error || !data) fail(error, "Could not create the event");
  await setChildren(supabase, data.id, householdId, v);
  return data.id;
}

export type Scope = "all" | "this" | "following";

async function getEvent(supabase: DB, eventId: string) {
  const { data, error } = await supabase.from("calendar_events").select("*, calendars!inner(source, read_only)").eq("id", eventId).single();
  if (error || !data) throw new MutationError("That event no longer exists or you can't see it.");
  return data;
}

/** UNTIL just before `before`, preserving everything else; COUNT is dropped. */
function truncateRule(rrule: string, before: Date): string {
  const r = parseRRule(rrule);
  delete r.count;
  r.until = new Date(before.getTime() - 1000);
  return formatRRule(r);
}

export async function updateEvent(
  supabase: DB,
  householdId: string,
  memberId: string | null,
  eventId: string,
  expectedVersion: number,
  v: EventInput,
  scope: Scope,
  originalStart?: string,
): Promise<string> {
  const ev = await getEvent(supabase, eventId);
  if (ev.version !== expectedVersion) throw new MutationError("Someone else changed this event. Reload to see the latest version.");
  const synced = ev.calendars.source !== "local";
  if (synced && ev.rrule && scope !== "all") throw new MutationError("For synced repeating events, edit the whole series here or edit single occurrences in the source calendar.");
  const row = toRow(v);

  if (!ev.rrule || scope === "all") {
    const timingChanged = ev.starts_at !== row.starts_at || ev.rrule !== row.rrule || ev.all_day !== row.all_day || ev.timezone !== row.timezone;
    const { data, error } = await supabase.from("calendar_events").update(row).eq("id", eventId).eq("version", expectedVersion).select("id");
    if (error) fail(error, "Could not save the event");
    if (!data?.length) throw new MutationError("Someone else changed this event. Reload to see the latest version.");
    // Exceptions are keyed by original start; a re-timed series invalidates them.
    if (timingChanged && ev.rrule) await supabase.from("event_exceptions").delete().eq("event_id", eventId);
    await setChildren(supabase, eventId, householdId, v);
    return eventId;
  }

  if (!originalStart) throw new MutationError("Missing occurrence");
  const orig = new Date(originalStart);

  if (scope === "this") {
    const { error } = await supabase.from("event_exceptions").upsert(
      { event_id: eventId, household_id: householdId, original_start: orig.toISOString(), cancelled: false, title: row.title, description: row.description, location: row.location, starts_at: row.starts_at, ends_at: row.ends_at },
      { onConflict: "event_id,original_start" },
    );
    if (error) fail(error, "Could not save this occurrence");
    return eventId;
  }

  // "This and following": end the old series before this occurrence, start a new one.
  if (orig.getTime() <= new Date(ev.starts_at).getTime()) return updateEvent(supabase, householdId, memberId, eventId, expectedVersion, v, "all");
  let newRule = row.rrule;
  const oldRule = parseRRule(ev.rrule);
  if (newRule && oldRule.count && row.rrule === formatRRule(oldRule)) {
    const before = expand({ startsAt: new Date(ev.starts_at), endsAt: new Date(ev.ends_at), timezone: ev.timezone, allDay: ev.all_day, startDate: ev.start_date, endDate: ev.end_date, rrule: ev.rrule }, new Date(0), orig).length;
    const r = parseRRule(newRule);
    r.count = Math.max(1, oldRule.count - before);
    newRule = formatRRule(r);
  }
  const truncated = truncateRule(ev.rrule, orig);
  const endOld = computeRecurrenceEnd({ startsAt: new Date(ev.starts_at), endsAt: new Date(ev.ends_at), timezone: ev.timezone, allDay: ev.all_day, startDate: ev.start_date, endDate: ev.end_date, rrule: truncated });
  const { data: upd, error: e1 } = await supabase.from("calendar_events").update({ rrule: truncated, recurrence_end: endOld?.toISOString() ?? null }).eq("id", eventId).eq("version", expectedVersion).select("id");
  if (e1) fail(e1, "Could not split the series");
  if (!upd?.length) throw new MutationError("Someone else changed this event. Reload to see the latest version.");
  await supabase.from("event_exceptions").delete().eq("event_id", eventId).gte("original_start", orig.toISOString());
  return createEvent(supabase, householdId, memberId, { ...v, rrule: newRule });
}

export async function deleteEvent(supabase: DB, eventId: string, expectedVersion: number, scope: Scope, householdId: string, originalStart?: string) {
  const ev = await getEvent(supabase, eventId);
  if (ev.version !== expectedVersion) throw new MutationError("Someone else changed this event. Reload to see the latest version.");
  const synced = ev.calendars.source !== "local";
  if (!ev.rrule || scope === "all") {
    if (synced) {
      // Tombstone: the push job deletes upstream, then removes the row.
      const { data, error } = await supabase.from("calendar_events").update({ deleted_at: new Date().toISOString() }).eq("id", eventId).eq("version", expectedVersion).select("id");
      if (error) fail(error, "Could not delete the event");
      if (!data?.length) throw new MutationError("Could not delete the event");
    } else {
      const { data, error } = await supabase.from("calendar_events").delete().eq("id", eventId).select("id");
      if (error) fail(error, "Could not delete the event");
      if (!data?.length) throw new MutationError("You don't have permission to delete this event.");
    }
    return;
  }
  if (synced) throw new MutationError("Delete single occurrences of synced repeating events in the source calendar.");
  if (!originalStart) throw new MutationError("Missing occurrence");
  const orig = new Date(originalStart);
  if (scope === "this") {
    const { error } = await supabase.from("event_exceptions").upsert(
      { event_id: eventId, household_id: householdId, original_start: orig.toISOString(), cancelled: true },
      { onConflict: "event_id,original_start" },
    );
    if (error) fail(error, "Could not delete this occurrence");
    return;
  }
  if (orig.getTime() <= new Date(ev.starts_at).getTime()) return deleteEvent(supabase, eventId, expectedVersion, "all", householdId);
  const truncated = truncateRule(ev.rrule, orig);
  const endOld = computeRecurrenceEnd({ startsAt: new Date(ev.starts_at), endsAt: new Date(ev.ends_at), timezone: ev.timezone, allDay: ev.all_day, startDate: ev.start_date, endDate: ev.end_date, rrule: truncated });
  const { error } = await supabase.from("calendar_events").update({ rrule: truncated, recurrence_end: endOld?.toISOString() ?? null }).eq("id", eventId).eq("version", expectedVersion);
  if (error) fail(error, "Could not delete the following occurrences");
}
