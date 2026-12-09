import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { loadOccurrences } from "@/lib/calendar/queries";
import { fmtTime, localDateKey } from "@/lib/format";
import { resolveAccessToken } from "./oauth";

type DB = SupabaseClient<Database>;
export interface AlexaEnvelope {
  version: string;
  session?: { application?: { applicationId?: string }; user?: { accessToken?: string } };
  context?: { System?: { application?: { applicationId?: string }; user?: { accessToken?: string } } };
  request: { type: string; timestamp: string; intent?: { name: string; slots?: Record<string, { value?: string }> } };
}

const say = (text: string, end = true, card?: "LinkAccount") => ({
  version: "1.0",
  response: { outputSpeech: { type: "PlainText", text: text.slice(0, 7000) }, shouldEndSession: end, ...(card ? { card: { type: card } } : {}) },
});
const list = (xs: string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);
const slot = (e: AlexaEnvelope, n: string) => e.request.intent?.slots?.[n]?.value?.trim() || null;
const ADULT = new Set(["owner", "admin", "adult"]);

function dateFor(value: string | null, tz: string): string {
  if (value && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  return localDateKey(new Date(), tz);
}

/** Handles one (already verified) Alexa request for a linked Family Hub member. */
export async function handleAlexa(e: AlexaEnvelope, admin: DB): Promise<object> {
  const t = e.request.type;
  if (t === "SessionEndedRequest") return { version: "1.0", response: {} };
  const link = await resolveAccessToken(admin, e.context?.System?.user?.accessToken ?? e.session?.user?.accessToken);
  if (!link) return say("To use Family Hub, link your account in the Alexa app. I've sent a card to help.", true, "LinkAccount");
  const m = link.member;
  const { data: house } = await admin.from("households").select("timezone,name,settings").eq("id", m.household_id).single();
  const tz = house?.timezone ?? "UTC";
  if (t === "LaunchRequest") return say(`Hi ${m.display_name}. You can ask what's on today, what's for dinner, add something to the grocery list, check your chores, or make an announcement.`, false);
  if (t !== "IntentRequest") return say("Sorry, I can't help with that.");
  const intent = e.request.intent?.name ?? "";
  try {
    switch (intent) {
      case "AgendaIntent": {
        const day = dateFor(slot(e, "day"), tz);
        const from = new Date(`${day}T00:00:00Z`).getTime() - 14 * 3600_000, to = from + 48 * 3600_000;
        const { occurrences, calendars } = await loadOccurrences(admin, m.household_id, new Date(from), new Date(to));
        // Speakers are shared: only household calendars (and adults-only ones for adults), never private events.
        const ok = new Set(calendars.filter((c) => c.visibility === "household" || (c.visibility === "adults" && ADULT.has(m.role))).map((c) => c.id));
        const items = occurrences
          .filter((o) => ok.has(o.calendarId) && o.visibility !== "private" && (o.allDay ? o.startDate! <= day && day < o.endDate! : localDateKey(o.start, tz) === day))
          .sort((a, b) => Number(b.allDay) - Number(a.allDay) || a.start.localeCompare(b.start));
        const when = day === localDateKey(new Date(), tz) ? "today" : day === localDateKey(new Date(Date.now() + 86400_000), tz) ? "tomorrow" : `on ${new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "long", month: "long", day: "numeric" }).format(new Date(`${day}T12:00:00Z`))}`;
        if (!items.length) return say(`There's nothing on the family calendar ${when}.`);
        return say(`${when[0]!.toUpperCase()}${when.slice(1)} you have ${items.length === 1 ? "one thing" : `${items.length} things`}: ${list(items.slice(0, 8).map((o) => (o.allDay ? o.title : `${o.title} at ${fmtTime(o.start, tz, false)}`)))}${items.length > 8 ? ", and more" : ""}.`);
      }
      case "MealIntent": {
        const day = dateFor(slot(e, "day"), tz);
        const { data, error } = await admin.rpc("alexa_meals", { p_member_id: m.id, p_date: day });
        if (error) throw error;
        if (!data?.length) return say("Nothing is planned yet.");
        const dinner = data.filter((x) => x.slot === "dinner");
        return say(dinner.length ? `Dinner is ${list(dinner.map((x) => x.title))}.` : `Planned: ${list(data.map((x) => `${x.slot}, ${x.title}`))}.`);
      }
      case "ReadListIntent": {
        const { data, error } = await admin.rpc("alexa_list_items", { p_member_id: m.id, p_list_name: slot(e, "list") as string });
        if (error) throw error;
        if (!data?.length) return say(slot(e, "list") ? `I couldn't find a list called ${slot(e, "list")}.` : "You don't have a grocery list yet.");
        const l = data[0]!;
        return say(l.items.length ? `On ${l.list_name}: ${list(l.items.slice(0, 15))}${l.items.length > 15 ? ", and more" : ""}.` : `${l.list_name} is empty.`);
      }
      case "AddToListIntent": {
        const item = slot(e, "item");
        if (!item) return say("What should I add?", false);
        const { data, error } = await admin.rpc("alexa_add_list_item", { p_member_id: m.id, p_list_name: slot(e, "list") as string, p_item: item });
        if (error) throw error;
        return say(data ? `Added ${item} to ${data}.` : slot(e, "list") ? `I couldn't find a list called ${slot(e, "list")}.` : "You don't have a grocery list yet. Make one in Family Hub first.");
      }
      case "ChoresIntent": {
        const { data, error } = await admin.rpc("alexa_chores", { p_member_id: m.id });
        if (error) throw error;
        const left = (data ?? []).filter((c) => !c.done).map((c) => c.title);
        return say(left.length ? `You still have ${list(left)}.` : (data ?? []).length ? "All your chores are done today. Nice work!" : "You don't have any chores today.");
      }
      case "CompleteChoreIntent": {
        const name = slot(e, "chore");
        if (!name) return say("Which chore did you finish?", false);
        const { data, error } = await admin.rpc("alexa_complete_chore", { p_member_id: m.id, p_name: name });
        if (error) throw error;
        const r = data?.[0];
        if (!r) return say(`I couldn't find a chore called ${name} for you today.`);
        return say(r.status === "already" ? `${r.title} is already done today.` : r.status === "pending" ? `Marked ${r.title} done. A grown-up will check it.` : `Marked ${r.title} done.`);
      }
      case "AnnounceIntent": case "AnnounceRoomIntent": {
        const text = slot(e, "message");
        if (!text) return say("What should I announce?", false);
        const room = slot(e, "room");
        const { data, error } = await admin.rpc("alexa_announce", { p_member_id: m.id, p_text: text, p_room: room as string });
        if (error) throw error;
        return say(data ? `Announcing on ${data === 1 ? "one display" : `${data} displays`}.` : room ? `I couldn't find a display in the ${room}.` : "There aren't any displays to announce on.");
      }
      case "AMAZON.HelpIntent":
        return say("Try: what's on today, what's for dinner, add milk to the grocery list, what chores do I have, I finished feed the dog, or announce dinner is ready.", false);
      case "AMAZON.CancelIntent": case "AMAZON.StopIntent":
        return say("Okay.");
      default:
        return say("Sorry, I didn't get that. Say help to hear what I can do.", false);
    }
  } catch (err) {
    const msg = (err as { message?: string }).message ?? "";
    if (/Not allowed/.test(msg)) return say("Your Family Hub account isn't allowed to do that.");
    return say("Something went wrong in Family Hub. Please try again.");
  }
}
