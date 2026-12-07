import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { buildOccurrences, type CalendarRow, type DisplayOccurrence, type EventRow, type ExceptionRow } from "./occurrences";
import { expand } from "./recurrence";
import type { BusyItem } from "./conflicts";

type DB = SupabaseClient<Database>;

const EVENT_COLS =
  "id,calendar_id,title,description,location,category,color,all_day,starts_at,ends_at,start_date,end_date,timezone,rrule,visibility,travel_minutes_before,travel_minutes_after,version,created_by_member";

export async function loadCalendars(supabase: DB, householdId: string): Promise<CalendarRow[]> {
  const { data, error } = await supabase
    .from("calendars")
    .select("id,name,color,kind,read_only,source,visibility,owner_member_id,show_on_dashboard")
    .eq("household_id", householdId)
    .order("created_at");
  if (error) throw error;
  return data ?? [];
}

/** All occurrences the caller may see in [from, to). RLS filters rows; recurrence expands here. */
export async function loadOccurrences(supabase: DB, householdId: string, from: Date, to: Date, opts: { calendarIds?: string[] } = {}): Promise<{ occurrences: DisplayOccurrence[]; calendars: CalendarRow[] }> {
  const calendars = await loadCalendars(supabase, householdId);
  const margin = 31 * 86400_000;
  const fromM = new Date(from.getTime() - margin).toISOString();
  const toM = new Date(to.getTime() + margin).toISOString();

  let single = supabase.from("calendar_events").select(EVENT_COLS).eq("household_id", householdId).is("deleted_at", null).is("rrule", null).lt("starts_at", toM).gt("ends_at", fromM);
  let recurring = supabase.from("calendar_events").select(EVENT_COLS).eq("household_id", householdId).is("deleted_at", null).not("rrule", "is", null).lt("starts_at", toM).or(`recurrence_end.is.null,recurrence_end.gt.${fromM}`);
  if (opts.calendarIds?.length) {
    single = single.in("calendar_id", opts.calendarIds);
    recurring = recurring.in("calendar_id", opts.calendarIds);
  }
  const [s, r] = await Promise.all([single.limit(5000), recurring.limit(2000)]);
  if (s.error) throw s.error;
  if (r.error) throw r.error;
  const events = [...(s.data ?? []), ...(r.data ?? [])] as EventRow[];
  const ids = events.map((e) => e.id);

  const [exRes, memRes, remRes] = ids.length
    ? await Promise.all([
        supabase.from("event_exceptions").select("event_id,original_start,cancelled,title,description,location,starts_at,ends_at").in("event_id", ids),
        supabase.from("event_members").select("event_id,member_id").in("event_id", ids),
        supabase.from("event_reminders").select("event_id,minutes_before").in("event_id", ids),
      ])
    : [{ data: [] as ExceptionRow[] }, { data: [] as { event_id: string; member_id: string }[] }, { data: [] as { event_id: string; minutes_before: number }[] }];
  const remindersByEvent = new Map<string, number[]>();
  for (const r of remRes.data ?? []) remindersByEvent.set(r.event_id, [...(remindersByEvent.get(r.event_id) ?? []), r.minutes_before]);
  const membersByEvent = new Map<string, string[]>();
  for (const m of memRes.data ?? []) membersByEvent.set(m.event_id, [...(membersByEvent.get(m.event_id) ?? []), m.member_id]);
  return { occurrences: buildOccurrences(events, (exRes.data ?? []) as ExceptionRow[], calendars, membersByEvent, from, to, remindersByEvent), calendars };
}

/** Busy-only blocks (no titles) from events the caller cannot see, for conflict checks. */
export async function loadHiddenBusy(supabase: DB, householdId: string, from: Date, to: Date): Promise<BusyItem[]> {
  const { data, error } = await supabase.rpc("busy_blocks", { p_household_id: householdId, p_from: from.toISOString(), p_to: to.toISOString() });
  if (error) throw error;
  const out: BusyItem[] = [];
  for (const b of data ?? []) {
    const cancelled = new Set((b.cancelled_starts ?? []).map((x: string) => new Date(x).getTime()));
    for (const o of expand({ startsAt: new Date(b.starts_at), endsAt: new Date(b.ends_at), timezone: b.timezone, allDay: b.all_day, startDate: b.start_date, endDate: b.end_date, rrule: b.rrule }, from, to, { cancelled })) {
      out.push({ id: `busy:${b.event_id}:${o.originalStart.toISOString()}`, start: o.start, end: o.end, memberIds: b.member_ids ?? [], allDay: b.all_day });
    }
  }
  return out;
}
