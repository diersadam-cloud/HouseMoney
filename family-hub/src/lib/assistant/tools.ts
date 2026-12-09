import "server-only";
import { z } from "zod";
import type Anthropic from "@anthropic-ai/sdk";
import type { AppContext } from "@/lib/session";
import { createUserClient } from "@/lib/supabase/server";
import { loadOccurrences } from "@/lib/calendar/queries";
import { createEvent, eventInputSchema } from "@/lib/calendar/mutations";
import { loadChoreBoard } from "@/lib/chores/data";
import { localDateKey } from "@/lib/format";
import { matchName } from "@/lib/voice/intents";
import type { ToolOutcome } from "./loop";

type Tool = Anthropic.Beta.BetaTool;
const obj = (properties: Record<string, unknown>, required: string[]): Tool["input_schema"] => ({ type: "object", properties, required, additionalProperties: false });
const date = { type: "string", description: "YYYY-MM-DD in the household's time zone" };

/** Read tools run straight away; WRITE tools wait for the person to confirm in the chat. */
export const WRITE_TOOLS = new Set(["add_list_items", "create_event", "mark_chore_done", "send_announcement"]);

export const ASSISTANT_TOOLS: Tool[] = [
  { name: "get_calendar", description: "Events between two dates (inclusive), with times, calendars and who they're for. Max 62 days.", strict: true, input_schema: obj({ from: date, to: date }, ["from", "to"]) },
  { name: "get_meal_plan", description: "Planned meals between two dates (inclusive).", strict: true, input_schema: obj({ from: date, to: date }, ["from", "to"]) },
  { name: "get_lists", description: "The household's lists with their open (not ticked) items.", strict: true, input_schema: obj({}, []) },
  { name: "get_chores", description: "Today's chores with who they're for and whether they're done, plus everyone's points.", strict: true, input_schema: obj({}, []) },
  { name: "search_documents", description: "Find stored documents/warranties by words in the title, item or notes. Returns details and end dates, not file contents.", strict: true, input_schema: obj({ query: { type: "string" } }, ["query"]) },
  { name: "get_house_jobs", description: "Recurring house-care jobs and when each is next due.", strict: true, input_schema: obj({}, []) },
  { name: "add_list_items", description: "Add items to a list (default: the grocery list). Needs the person's confirmation.", strict: true,
    input_schema: obj({ list: { type: ["string", "null"], description: "List name, or null for the grocery list" }, items: { type: "array", items: { type: "string" }, description: "1-20 short item names" } }, ["list", "items"]) },
  { name: "create_event", description: "Create a calendar event. Needs the person's confirmation. Use local times in the household time zone.", strict: true,
    input_schema: obj({
      title: { type: "string" }, calendar: { type: ["string", "null"], description: "Calendar name, or null for the first shared calendar" },
      all_day: { type: "boolean" }, start: { type: "string", description: "YYYY-MM-DDTHH:mm for timed events, YYYY-MM-DD for all-day" },
      end: { type: "string", description: "YYYY-MM-DDTHH:mm for timed events, YYYY-MM-DD (inclusive) for all-day" },
      location: { type: ["string", "null"] }, people: { type: "array", items: { type: "string" }, description: "Names of family members it is for" },
    }, ["title", "calendar", "all_day", "start", "end", "location", "people"]) },
  { name: "mark_chore_done", description: "Mark one of today's chores done for a person. Needs the person's confirmation.", strict: true,
    input_schema: obj({ chore: { type: "string" }, person: { type: ["string", "null"], description: "Name, or null for the person you're talking to" } }, ["chore", "person"]) },
  { name: "send_announcement", description: "Speak an announcement on the wall displays. Needs the person's confirmation.", strict: true,
    input_schema: obj({ text: { type: "string" }, room: { type: ["string", "null"], description: "Room name, or null for every display" } }, ["text", "room"]) },
];

const ok = (v: unknown): ToolOutcome => ({ content: JSON.stringify(v) });
const err = (m: string): ToolOutcome => ({ content: m, isError: true });
const span = (from: string, to: string, maxDays: number) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || to < from) return null;
  return (Date.parse(to) - Date.parse(from)) / 86400_000 <= maxDays ? { from, to } : null;
};

/** One-line description of a write, shown to the person before anything changes. */
export function describeWrite(name: string, input: unknown): string | null {
  if (!WRITE_TOOLS.has(name)) return null;
  const i = (input ?? {}) as Record<string, unknown>;
  switch (name) {
    case "add_list_items": return `Add ${(Array.isArray(i.items) ? i.items : []).join(", ")} to ${i.list ?? "the grocery list"}`;
    case "create_event": return `Add “${i.title}” to ${i.calendar ?? "the family calendar"}: ${i.all_day ? `${i.start}${i.end && i.end !== i.start ? ` to ${i.end}` : ""} (all day)` : `${String(i.start).replace("T", " ")} – ${String(i.end).replace("T", " ")}`}${i.location ? ` at ${i.location}` : ""}`;
    case "mark_chore_done": return `Mark “${i.chore}” done${i.person ? ` for ${i.person}` : ""}`;
    case "send_announcement": return `Announce “${i.text}” on ${i.room ? `the ${i.room} display` : "every display"}`;
  }
  return null;
}

/** Runs a tool as the signed-in person: RLS and the usual permission checks apply to everything. */
export async function runTool(ctx: AppContext, name: string, input: unknown): Promise<ToolOutcome> {
  const supabase = await createUserClient();
  const hh = ctx.household.id, tz = ctx.household.timezone;
  const i = (input ?? {}) as Record<string, unknown>;
  const people = ctx.members.filter((m) => m.kind === "person" && m.is_active && m.role !== "display");
  const who = (n: unknown) => (typeof n === "string" ? people.find((p) => p.display_name.toLowerCase() === n.toLowerCase()) ?? matchName(people.map((p) => ({ ...p, name: p.display_name })), n) : null);
  const name_ = (id: string | null) => people.find((p) => p.id === id)?.display_name ?? null;
  try {
    switch (name) {
      case "get_calendar": {
        if (!ctx.can("calendar", "view")) return err("Not allowed to read the calendar.");
        const r = span(String(i.from), String(i.to), 62);
        if (!r) return err("Give from/to as YYYY-MM-DD, at most 62 days apart.");
        const from = new Date(`${r.from}T00:00:00Z`).getTime() - 14 * 3600_000, to = new Date(`${r.to}T00:00:00Z`).getTime() + 38 * 3600_000;
        const { occurrences, calendars } = await loadOccurrences(supabase, hh, new Date(from), new Date(to));
        const cal = new Map(calendars.map((c) => [c.id, c.name]));
        const items = occurrences.filter((o) => { const d = o.allDay ? o.startDate! : localDateKey(o.start, tz); return o.allDay ? o.startDate! <= r.to && r.from < o.endDate! : d >= r.from && d <= r.to; })
          .slice(0, 300).map((o) => ({ title: o.title, all_day: o.allDay, start: o.allDay ? o.startDate : new Date(o.start).toLocaleString("sv-SE", { timeZone: tz }).slice(0, 16), end: o.allDay ? o.endDate : new Date(o.end).toLocaleString("sv-SE", { timeZone: tz }).slice(0, 16), calendar: cal.get(o.calendarId) ?? null, location: o.location ?? null, people: o.memberIds.map(name_).filter(Boolean) }));
        return ok({ time_zone: tz, events: items });
      }
      case "get_meal_plan": {
        if (!ctx.can("meals", "view")) return err("Not allowed to read meals.");
        const r = span(String(i.from), String(i.to), 62);
        if (!r) return err("Give from/to as YYYY-MM-DD, at most 62 days apart.");
        const { data } = await supabase.from("meal_plan_entries").select("date,slot,title,notes, recipes(title)").eq("household_id", hh).gte("date", r.from).lte("date", r.to).order("date");
        return ok((data ?? []).map((m) => ({ date: m.date, slot: m.slot, meal: m.title ?? m.recipes?.title ?? null, notes: m.notes })));
      }
      case "get_lists": {
        if (!ctx.can("lists", "view")) return err("Not allowed to read lists.");
        const { data } = await supabase.from("lists").select("id,name,kind, list_items(title,quantity,done_at)").eq("household_id", hh).is("archived_at", null).order("position");
        return ok((data ?? []).map((l) => ({ name: l.name, kind: l.kind, open_items: l.list_items.filter((x) => !x.done_at).slice(0, 100).map((x) => (x.quantity ? `${x.title} (${x.quantity})` : x.title)) })));
      }
      case "get_chores": {
        if (!ctx.can("chores", "view")) return err("Not allowed to read chores.");
        const b = await loadChoreBoard(ctx);
        return ok({ date: b.today, chores: b.dueToday.map((c) => ({ chore: c.title, for: name_(c.assigneeId) ?? "anyone", points: c.points, done: c.done ? (c.done.status === "approved" ? "done" : "waiting for approval") : "not yet" })), points: b.people.map((p) => ({ name: p.name, points: p.balance })) });
      }
      case "search_documents": {
        if (!ctx.can("home", "view")) return err("Not allowed to read documents.");
        const q = String(i.query ?? "").trim().toLowerCase().slice(0, 100);
        const { data } = await supabase.from("documents").select("title,category,item_name,purchased_on,expires_on,notes,file_name").eq("household_id", hh).limit(500);
        return ok((data ?? []).filter((d) => !q || `${d.title} ${d.item_name ?? ""} ${d.notes ?? ""} ${d.category}`.toLowerCase().includes(q)).slice(0, 30));
      }
      case "get_house_jobs": {
        if (!ctx.can("home", "view")) return err("Not allowed to read house care.");
        const { data } = await supabase.from("maintenance_tasks").select("title,area,next_due,interval_days,active").eq("household_id", hh).eq("active", true).order("next_due").limit(100);
        return ok(data ?? []);
      }
      case "add_list_items": {
        if (!ctx.can("lists", "edit")) return err("Not allowed to change lists.");
        const items = z.array(z.string().trim().min(1).max(200)).min(1).max(20).safeParse(i.items);
        if (!items.success) return err("Give 1-20 short item names.");
        const { data: lists } = await supabase.from("lists").select("id,name,kind").eq("household_id", hh).is("archived_at", null).order("position");
        const l = typeof i.list === "string" && i.list ? matchName(lists ?? [], i.list) : (lists ?? []).find((x) => x.kind === "grocery");
        if (!l) return err(typeof i.list === "string" ? `No list called ${i.list}.` : "There is no grocery list.");
        const { error } = await supabase.from("list_items").insert(items.data.map((t, k) => ({ list_id: l.id, household_id: hh, title: t, position: Date.now() / 1000 + k, source: "assistant" })));
        return error ? err("Couldn't add the items.") : ok({ added: items.data, list: l.name });
      }
      case "create_event": {
        if (!ctx.can("calendar", "create")) return err("Not allowed to create events.");
        const { data: cals } = await supabase.from("calendars").select("id,name,visibility,read_only").eq("household_id", hh).eq("read_only", false).order("created_at");
        const writable = (cals ?? []).filter((c) => c.visibility !== "private" || typeof i.calendar === "string");
        const cal = typeof i.calendar === "string" && i.calendar ? matchName(writable, i.calendar) : writable.find((c) => c.visibility === "household") ?? writable[0];
        if (!cal) return err(typeof i.calendar === "string" ? `No calendar called ${i.calendar} that you can add to.` : "There's no calendar to add to.");
        const memberIds = (Array.isArray(i.people) ? i.people : []).map(who).filter((m): m is NonNullable<typeof m> => !!m).map((m) => m.id);
        const v = eventInputSchema.safeParse(i.all_day
          ? { calendarId: cal.id, title: i.title, allDay: true, startDate: i.start, endDate: i.end, timezone: tz, memberIds, location: i.location ?? undefined }
          : { calendarId: cal.id, title: i.title, allDay: false, start: i.start, end: i.end, timezone: tz, memberIds, location: i.location ?? undefined });
        if (!v.success) return err(v.error.issues[0]?.message ?? "Invalid event details.");
        await createEvent(supabase, hh, ctx.member?.id ?? null, v.data);
        return ok({ created: v.data.title, calendar: cal.name });
      }
      case "mark_chore_done": {
        if (!ctx.can("chores", "edit")) return err("Not allowed to mark chores.");
        const m = i.person ? who(i.person) : ctx.member;
        if (!m) return err(`No family member called ${i.person}.`);
        const b = await loadChoreBoard(ctx);
        const c = matchName(b.dueToday.filter((x) => x.assigneeId === m.id || !x.assigneeId).map((x) => ({ ...x, name: x.title })), String(i.chore ?? ""));
        if (!c) return err(`No chore like “${i.chore}” for ${m.display_name} today.`);
        if (c.done) return ok({ already_done: c.title });
        const { data: status, error } = await supabase.rpc("complete_chore", { p_chore_id: c.id, p_member_id: m.id, p_date: b.today });
        return error ? err(error.message) : ok({ done: c.title, for: m.display_name, status });
      }
      case "send_announcement": {
        if (!ctx.can("intercom", "create")) return err("Not allowed to make announcements.");
        const text = String(i.text ?? "").trim().slice(0, 500);
        if (!text) return err("Nothing to announce.");
        const { error } = await supabase.rpc("send_spoken_announcement", typeof i.room === "string" && i.room ? { p_household_id: hh, p_text: text, p_rooms: [i.room] } : { p_household_id: hh, p_text: text, p_target_all: true });
        return error ? err(error.message) : ok({ announced: text, where: i.room ?? "every display" });
      }
      default: return err(`Unknown tool ${name}.`);
    }
  } catch (e) {
    return err(`That failed: ${(e as Error).message}`);
  }
}
