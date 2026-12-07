"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { createUserClient } from "@/lib/supabase/server";
import { getContext } from "@/lib/session";
import { createEvent, deleteEvent, eventInputSchema, MutationError, updateEvent, type Scope } from "@/lib/calendar/mutations";
import { loadHiddenBusy, loadOccurrences } from "@/lib/calendar/queries";
import { findFreeSlots, type BusyItem } from "@/lib/calendar/conflicts";
import { toBusy } from "@/lib/calendar/occurrences";

type Result = { error?: string; fieldErrors?: Record<string, string>; id?: string };

async function guard() {
  const ctx = await getContext();
  if (!ctx) throw new MutationError("Your session expired. Sign in again.");
  return ctx;
}

function wrap(e: unknown): Result {
  if (e instanceof MutationError) return { error: e.message };
  console.error("calendar action failed", e);
  return { error: "Something went wrong. Your change was not saved." };
}

export async function saveEventAction(payload: { eventId?: string; version?: number; scope?: Scope; originalStart?: string; input: unknown }): Promise<Result> {
  try {
    const ctx = await guard();
    const parsed = eventInputSchema.safeParse(payload.input);
    if (!parsed.success) return { fieldErrors: Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0]), i.message])) };
    const supabase = await createUserClient();
    const memberIds = new Set(ctx.members.map((m) => m.id));
    if (parsed.data.memberIds.some((id) => !memberIds.has(id))) return { error: "Unknown family member." };
    const id = payload.eventId
      ? await updateEvent(supabase, ctx.household.id, ctx.member?.id ?? null, payload.eventId, payload.version ?? -1, parsed.data, payload.scope ?? "all", payload.originalStart)
      : await createEvent(supabase, ctx.household.id, ctx.member?.id ?? null, parsed.data);
    revalidatePath("/", "layout");
    return { id };
  } catch (e) {
    return wrap(e);
  }
}

export async function deleteEventAction(payload: { eventId: string; version: number; scope: Scope; originalStart?: string }): Promise<Result> {
  try {
    const ctx = await guard();
    const supabase = await createUserClient();
    await deleteEvent(supabase, payload.eventId, payload.version, payload.scope, ctx.household.id, payload.originalStart);
    revalidatePath("/", "layout");
    return {};
  } catch (e) {
    return wrap(e);
  }
}

/** Drag-and-drop move: shifts one occurrence (or a single event) by whole minutes. */
export async function moveOccurrenceAction(payload: { eventId: string; version: number; originalStart: string; newStart: string; newEnd: string; recurring: boolean }): Promise<Result> {
  try {
    const ctx = await guard();
    const supabase = await createUserClient();
    const s = new Date(payload.newStart), e = new Date(payload.newEnd);
    if (!(s < e)) return { error: "Invalid time" };
    if (payload.recurring) {
      const { data: ev, error } = await supabase.from("calendar_events").select("title,description,location,calendars!inner(source)").eq("id", payload.eventId).single();
      if (error || !ev) return { error: "That event no longer exists." };
      if (ev.calendars.source !== "local") return { error: "Move single occurrences of synced repeating events in the source calendar." };
      const { error: e2 } = await supabase.from("event_exceptions").upsert(
        { event_id: payload.eventId, household_id: ctx.household.id, original_start: payload.originalStart, cancelled: false, starts_at: s.toISOString(), ends_at: e.toISOString() },
        { onConflict: "event_id,original_start" },
      );
      if (e2) return { error: /row-level/.test(e2.message) ? "You don't have permission to change this calendar." : e2.message };
    } else {
      const { data, error } = await supabase.from("calendar_events").update({ starts_at: s.toISOString(), ends_at: e.toISOString(), recurrence_end: e.toISOString() }).eq("id", payload.eventId).eq("version", payload.version).select("id");
      if (error) return { error: /row-level/.test(error.message) ? "You don't have permission to change this calendar." : error.message };
      if (!data?.length) return { error: "Someone else changed this event. Reload to see the latest version." };
    }
    revalidatePath("/", "layout");
    return {};
  } catch (e) {
    return wrap(e);
  }
}

const findSchema = z.object({ memberIds: z.array(z.uuid()).min(1).max(20), durationMinutes: z.number().int().min(15).max(600), days: z.number().int().min(1).max(30), dayStartHour: z.number().int().min(0).max(23), dayEndHour: z.number().int().min(1).max(24) });

/** "When is everyone free?" — deterministic search over visible events + busy-only blocks. */
export async function findTimeAction(input: unknown): Promise<{ error?: string; slots?: { start: string; end: string }[] }> {
  const ctx = await getContext();
  if (!ctx?.can("calendar", "view")) return { error: "Not allowed" };
  const parsed = findSchema.safeParse(input);
  if (!parsed.success) return { error: "Choose people and a duration." };
  const supabase = await createUserClient();
  const from = new Date();
  const to = new Date(from.getTime() + parsed.data.days * 86400_000);
  const [{ occurrences }, hidden] = await Promise.all([loadOccurrences(supabase, ctx.household.id, from, to), loadHiddenBusy(supabase, ctx.household.id, from, to)]);
  const busy: BusyItem[] = [...occurrences.map(toBusy), ...hidden];
  const slots = findFreeSlots(busy, { ...parsed.data, from, to, timeZone: ctx.household.timezone, maxResults: 8 });
  return { slots: slots.map((s) => ({ start: s.start.toISOString(), end: s.end.toISOString() })) };
}

const calendarSchema = z.object({
  name: z.string().trim().min(1).max(80),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  kind: z.enum(["family", "personal", "school", "work", "maintenance", "meals", "holidays", "other"]),
  visibility: z.enum(["household", "adults", "private"]),
  personal: z.boolean().default(false),
});

export async function saveCalendarAction(id: string | null, input: unknown): Promise<Result> {
  const ctx = await getContext();
  if (!ctx) return { error: "Sign in again." };
  const parsed = calendarSchema.safeParse(input);
  if (!parsed.success) return { error: "Check the calendar name and color." };
  const v = parsed.data;
  const supabase = await createUserClient();
  const owner = v.personal || v.visibility === "private" ? ctx.member?.id ?? null : null;
  if (v.visibility === "private" && !owner) return { error: "Private calendars belong to a person." };
  if (id) {
    const { data, error } = await supabase.from("calendars").update({ name: v.name, color: v.color, kind: v.kind, visibility: v.visibility }).eq("id", id).select("id");
    if (error || !data?.length) return { error: error?.message ?? "You can't change this calendar." };
  } else {
    const { error } = await supabase.from("calendars").insert({ household_id: ctx.household.id, name: v.name, color: v.color, kind: v.kind, visibility: v.visibility, owner_member_id: owner });
    if (error) return { error: /row-level/.test(error.message) ? "You don't have permission to create calendars." : error.message };
  }
  revalidatePath("/", "layout");
  return {};
}

export async function toggleCalendarOnDashboard(id: string, show: boolean): Promise<Result> {
  const supabase = await createUserClient();
  const { error } = await supabase.from("calendars").update({ show_on_dashboard: show }).eq("id", id);
  revalidatePath("/", "layout");
  return error ? { error: error.message } : {};
}

export async function deleteCalendarAction(id: string): Promise<Result> {
  const supabase = await createUserClient();
  const { data, error } = await supabase.from("calendars").delete().eq("id", id).select("id");
  revalidatePath("/", "layout");
  if (error) return { error: error.message };
  return data?.length ? {} : { error: "You can't delete this calendar." };
}
