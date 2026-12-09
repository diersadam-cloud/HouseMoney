import { NextResponse } from "next/server";
import { getContext } from "@/lib/session";
import { createUserClient } from "@/lib/supabase/server";
import { loadDashboard } from "@/lib/dashboard/data";
import { fmtTime, localDateKey } from "@/lib/format";

/**
 * Everything a display needs to keep working offline, built from data the caller can see
 * (RLS applies). The display stores it and falls back to it when the network is down.
 */
export async function GET() {
  const ctx = await getContext();
  if (!ctx) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const d = await loadDashboard(ctx);
  const supabase = await createUserClient();
  const until = new Date(Date.now() + 26 * 3600_000).toISOString();
  const { data: scheduled } = ctx.deviceId ? await supabase.from("announcements")
    .select("id,text,priority,scheduled_for,expires_at,target_all,target_device_ids,target_rooms,voice,rate,chime,volume,status")
    .eq("household_id", ctx.household.id).eq("status", "scheduled").lte("scheduled_for", until).limit(50) : { data: [] };
  const { data: me } = ctx.deviceId ? await supabase.from("devices").select("room").eq("id", ctx.deviceId).maybeSingle() : { data: null };
  const room = me?.room?.toLowerCase() ?? null;
  const people = Object.fromEntries((d.chores?.people ?? []).map((p) => [p.id, p.name]));
  const days = Array.from({ length: 7 }, (_, i) => localDateKey(new Date(Date.now() + i * 86400_000), d.tz));
  return NextResponse.json({
    version: 1,
    generatedAt: new Date().toISOString(),
    householdName: ctx.household.name,
    tz: d.tz,
    today: d.today,
    events: d.occurrences
      .filter((o) => days.includes(o.allDay ? o.startDate! : localDateKey(o.start, d.tz)))
      .slice(0, 80)
      .map((o) => ({ title: o.title, day: o.allDay ? o.startDate! : localDateKey(o.start, d.tz), time: o.allDay ? null : fmtTime(o.start, d.tz, d.clock24h), color: o.color })),
    chores: (d.chores?.dueToday ?? []).map((c) => ({ id: c.id, title: c.title, emoji: c.emoji, person: c.assigneeId ? people[c.assigneeId] ?? null : null, assigneeId: c.assigneeId, done: Boolean(c.done) })),
    routines: (d.chores?.routines ?? []).filter((r) => r.dueToday).map((r) => ({ id: r.id, title: r.title, person: people[r.memberId] ?? null, steps: r.steps.map((s) => ({ id: s.id, title: s.title, emoji: s.emoji, checked: s.checked })) })),
    people: (d.chores?.people ?? []).map((p) => ({ id: p.id, name: p.name })),
    maintenance: d.maintenance.map((m) => ({ title: m.title, due: m.next_due, overdue: m.next_due < d.today })),
    reminders: d.notifications.slice(0, 10).map((n) => ({ title: n.title, body: n.body })),
    meals: d.meals.filter((m) => m.date === d.today).map((m) => ({ slot: m.slot, title: m.title })),
    // Scheduled announcements this display would play, so it can still play them offline.
    announcements: (scheduled ?? [])
      .filter((a) => a.target_all || (ctx.deviceId && a.target_device_ids.includes(ctx.deviceId)) || (room && a.target_rooms.some((r) => r.toLowerCase() === room)))
      .map((a) => ({ id: a.id, text: a.text, priority: a.priority, at: a.scheduled_for, expiresAt: a.expires_at, voice: a.voice, rate: a.rate, chime: a.chime, volume: a.volume })),
  }, { headers: { "cache-control": "no-store" } });
}
