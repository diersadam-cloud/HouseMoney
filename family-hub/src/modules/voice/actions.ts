"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { getContext } from "@/lib/session";
import { createUserClient } from "@/lib/supabase/server";
import { loadOccurrences } from "@/lib/calendar/queries";
import { loadChoreBoard } from "@/lib/chores/data";
import { fmtTime, localDateKey } from "@/lib/format";
import { HELP, matchName, parseVoice, type VoiceIntent } from "@/lib/voice/intents";
import { controlSmartEntity } from "@/modules/smarthome/actions";
import { isAdultRole } from "@/lib/permissions/defaults";

export interface VoiceResult { say: string; heard: VoiceIntent["kind"]; navigate?: string; timer?: { seconds: number; label: string | null } }

const list = (xs: string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
const dayKey = (tz: string, offsetDays: number) => localDateKey(new Date(Date.now() + offsetDays * 86400_000), tz);
const NO = "Sorry, this screen isn't allowed to do that.";

/** Runs one spoken (or typed) command as the current person or display. Everything goes through RLS and the normal permission checks. */
export async function runVoiceCommand(text: string): Promise<VoiceResult> {
  const said = z.string().trim().min(1).max(300).safeParse(text);
  if (!said.success) return { say: "I didn't catch that.", heard: "unknown" };
  const ctx = await getContext();
  if (!ctx) return { say: "Please sign in first.", heard: "unknown" };
  const intent = parseVoice(said.data);
  const tz = ctx.household.timezone;
  const supabase = await createUserClient();
  const hh = ctx.household.id;
  const people = ctx.members.filter((m) => m.kind === "person" && m.is_active && m.role !== "display");
  const person = (name: string | null) => (name ? people.find((p) => p.display_name.toLowerCase() === name.toLowerCase() || p.display_name.toLowerCase().startsWith(`${name.toLowerCase()} `)) ?? null : null);
  const r = (say: string, extra: Partial<VoiceResult> = {}): VoiceResult => ({ say, heard: intent.kind, ...extra });

  try {
    switch (intent.kind) {
      case "help": return r(HELP);
      case "time": return r(`It's ${fmtTime(new Date(), tz, false)}.`);
      case "navigate": return r("Okay.", { navigate: intent.to });
      case "timer": {
        const mins = Math.floor(intent.seconds / 60), secs = intent.seconds % 60;
        const span = [mins ? `${mins} minute${mins === 1 ? "" : "s"}` : "", secs ? `${secs} second${secs === 1 ? "" : "s"}` : ""].filter(Boolean).join(" and ");
        return r(`${intent.label ? `${intent.label[0]!.toUpperCase()}${intent.label.slice(1)} timer` : "Timer"} set for ${span}.`, { timer: { seconds: intent.seconds, label: intent.label } });
      }
      case "agenda": {
        if (!ctx.can("calendar", "view")) return r(NO);
        const day = dayKey(tz, intent.day === "tomorrow" ? 1 : 0);
        const from = new Date(`${day}T00:00:00Z`).getTime() - 14 * 3600_000;
        const { occurrences } = await loadOccurrences(supabase, hh, new Date(from), new Date(from + 48 * 3600_000));
        // Read aloud in a shared room: never private events, even your own.
        const items = occurrences.filter((o) => o.visibility !== "private" && (o.allDay ? o.startDate! <= day && day < o.endDate! : localDateKey(o.start, tz) === day))
          .sort((a, b) => Number(b.allDay) - Number(a.allDay) || a.start.localeCompare(b.start));
        if (!items.length) return r(`There's nothing on the family calendar ${intent.day}.`);
        return r(`${intent.day === "today" ? "Today" : "Tomorrow"}: ${list(items.slice(0, 8).map((o) => (o.allDay ? o.title : `${o.title} at ${fmtTime(o.start, tz, false)}`)))}${items.length > 8 ? ", and more" : ""}.`);
      }
      case "meals": {
        if (!ctx.can("meals", "view")) return r(NO);
        const day = dayKey(tz, intent.day === "tomorrow" ? 1 : 0);
        const { data } = await supabase.from("meal_plan_entries").select("slot,title, recipes(title)").eq("household_id", hh).eq("date", day);
        const name = (x: { title: string | null; recipes: { title: string } | null }) => x.title ?? x.recipes?.title ?? "something";
        const dinner = (data ?? []).filter((x) => x.slot === "dinner");
        if (!data?.length) return r(`Nothing is planned for ${intent.day} yet.`);
        return r(dinner.length ? `Dinner ${intent.day === "today" ? "tonight" : "tomorrow"} is ${list(dinner.map(name))}.` : `Planned ${intent.day}: ${list(data.map((x) => `${x.slot}, ${name(x)}`))}.`);
      }
      case "list_read": case "list_add": {
        if (!ctx.can("lists", intent.kind === "list_add" ? "edit" : "view")) return r(NO);
        const { data: lists } = await supabase.from("lists").select("id,name,kind").eq("household_id", hh).is("archived_at", null).order("position");
        const target = intent.list ? matchName(lists ?? [], intent.list) : (lists ?? []).find((l) => l.kind === "grocery") ?? null;
        if (!target) return r(intent.list ? `I couldn't find a list called ${intent.list}.` : "There's no grocery list yet. Make one in Lists first.");
        if (intent.kind === "list_read") {
          const { data: items } = await supabase.from("list_items").select("title").eq("list_id", target.id).is("done_at", null).order("position").limit(16);
          return r(items?.length ? `On ${target.name}: ${list(items.slice(0, 15).map((i) => i.title))}${items.length > 15 ? ", and more" : ""}.` : `${target.name} is empty.`);
        }
        const { data: open } = await supabase.from("list_items").select("title").eq("list_id", target.id).is("done_at", null);
        const have = new Set((open ?? []).map((i) => i.title.toLowerCase()));
        const fresh = intent.items.filter((i) => !have.has(i.toLowerCase())).map((i) => i.slice(0, 200));
        if (fresh.length) {
          const { error } = await supabase.from("list_items").insert(fresh.map((title, k) => ({ list_id: target.id, household_id: hh, title: title[0]!.toUpperCase() + title.slice(1), position: Date.now() / 1000 + k, source: "voice" })));
          if (error) return r(/row-level|permission/i.test(error.message) ? NO : "Sorry, that didn't save.");
          revalidatePath("/lists");
        }
        return r(fresh.length ? `Added ${list(fresh)} to ${target.name}.` : `${list(intent.items)} ${intent.items.length === 1 ? "is" : "are"} already on ${target.name}.`);
      }
      case "chores": {
        if (!ctx.can("chores", "view")) return r(NO);
        const who = intent.person ? person(intent.person) : ctx.member;
        if (!who) return r(intent.person ? `I don't know anyone called ${intent.person}.` : "Whose chores? Try: what chores does Riley have.");
        const b = await loadChoreBoard(ctx);
        const mine = b.dueToday.filter((c) => c.assigneeId === who.id || !c.assigneeId);
        const left = mine.filter((c) => !c.done).map((c) => c.title);
        const you = who.id === ctx.member?.id ? "You" : who.display_name;
        return r(left.length ? `${you} still ${who.id === ctx.member?.id ? "have" : "has"} ${list(left)}.` : mine.length ? `All of ${who.id === ctx.member?.id ? "your" : `${who.display_name}'s`} chores are done today.` : `${you} ${who.id === ctx.member?.id ? "don't" : "doesn't"} have any chores today.`);
      }
      case "chore_done": {
        if (!ctx.can("chores", "edit")) return r(NO);
        const who = intent.person ? person(intent.person) : ctx.member;
        if (!who) return r(intent.person ? `I don't know anyone called ${intent.person}.` : "Who finished it? Say, for example: Riley finished feed the dog.");
        const b = await loadChoreBoard(ctx);
        const c = matchName(b.dueToday.filter((x) => x.assigneeId === who.id || !x.assigneeId).map((x) => ({ ...x, name: x.title })), intent.chore);
        if (!c) return r(`I couldn't find ${intent.chore} on ${who.id === ctx.member?.id ? "your" : `${who.display_name}'s`} chores today.`);
        if (c.done) return r(`${c.title} is already done today.`);
        const { data: status, error } = await supabase.rpc("complete_chore", { p_chore_id: c.id, p_member_id: who.id, p_date: b.today });
        if (error) return r(/not allowed|permission/i.test(error.message) ? NO : error.message);
        revalidatePath("/chores"); revalidatePath("/display");
        return r(status === "pending" ? `Marked ${c.title} done. A grown-up will check it.` : `Marked ${c.title} done. Nice work!`);
      }
      case "announce": {
        if (!ctx.can("intercom", "create")) return r(NO);
        const { error } = await supabase.rpc("send_spoken_announcement", intent.room
          ? { p_household_id: hh, p_text: intent.text.slice(0, 500), p_rooms: [intent.room] }
          : { p_household_id: hh, p_text: intent.text.slice(0, 500), p_target_all: true });
        if (error) return r(/not allowed/i.test(error.message) ? NO : "Sorry, that announcement didn't go out.");
        return r(intent.room ? `Announcing in the ${intent.room}.` : "Announcing to everyone.");
      }
      case "smart": case "smart_temp": {
        if (!ctx.can("smarthome", "view")) return r(NO);
        const { data: ents } = await supabase.from("smart_entities").select("id,name,domain,last_attributes").eq("household_id", hh);
        if (intent.kind === "smart_temp") {
          const climates = (ents ?? []).filter((e) => e.domain === "climate");
          const e = intent.target && !/^(heating|thermostat|temperature)$/.test(intent.target) ? matchName(climates, intent.target) : climates[0];
          if (!e) return r("I couldn't find a thermostat.");
          const res = await controlSmartEntity(e.id, "set_temperature", intent.value);
          return r(res.error ?? `${e.name} set to ${intent.value} degrees.`);
        }
        if (intent.action === "unlock" || intent.action === "open") return r(`For safety, ${intent.action} things from the Smart home screen${isAdultRole(ctx.role) ? "" : " as an adult"}.`);
        const e = matchName(ents ?? [], intent.target);
        if (!e) return r(`I couldn't find ${intent.target}.`);
        const op = intent.action === "activate" ? "activate" : intent.action;
        const res = await controlSmartEntity(e.id, op);
        if (res.error) return r(res.error);
        return r(intent.action === "activate" ? `Running ${e.name}.` : intent.action === "lock" ? `Locking ${e.name}.` : `${e.name} ${intent.action === "on" ? "on" : intent.action === "off" ? "off" : intent.action === "close" ? "closing" : intent.action}.`);
      }
      default:
        return r(`Sorry, I don't know how to do that yet. ${HELP}`);
    }
  } catch {
    return r("Sorry, something went wrong.");
  }
}
