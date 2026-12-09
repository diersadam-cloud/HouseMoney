import "server-only";
import { loadChoreBoard, type ChoreBoard } from "@/lib/chores/data";
import { createUserClient } from "@/lib/supabase/server";
import { loadOccurrences } from "@/lib/calendar/queries";
import { addDays, localParts, parseYMD, startOfLocalDay, ymdToString } from "@/lib/calendar/recurrence";
import { findConflicts } from "@/lib/calendar/conflicts";
import { toBusy, type DisplayOccurrence } from "@/lib/calendar/occurrences";
import { parseHouseholdSettings } from "@/lib/settings";
import { readWeather, type WeatherView } from "@/lib/weather/service";
import type { AppContext, Member } from "@/lib/session";
import { isWidgetType, WIDGETS, type WidgetConfig } from "./registry";

export interface Birthday {
  member: Pick<Member, "id" | "display_name" | "color" | "avatar_emoji" | "kind">;
  date: string;
  daysAway: number;
  turning: number | null;
}

export interface DashboardData {
  tz: string;
  clock24h: boolean;
  weekStartsOn: 0 | 1;
  now: string;
  today: string; // YYYY-MM-DD local
  occurrences: DisplayOccurrence[]; // today .. +42 days
  conflictsToday: number;
  members: Member[];
  birthdays: Birthday[];
  weather: WeatherView;
  notifications: { id: string; title: string; body: string | null; priority: string; created_at: string }[];
  lists: { id: string; name: string; kind: string; open: number; items: { id: string; title: string; quantity: string | null }[] }[];
  canTick: boolean;
  chores: ChoreBoard | null;
  meals: { date: string; slot: string; title: string }[];
  maintenance: { id: string; title: string; next_due: string; area: string | null }[];
  canDoMaintenance: boolean;
  choreViewer: { memberId: string | null; deviceId: string | null; canEdit: boolean; canManage: boolean };
  layout: { id: string; name: string } | null;
  widgets: WidgetConfig[];
  canEditLayout: boolean;
}

export function upcomingBirthdays(members: Member[], todayYmd: string, withinDays = 60): Birthday[] {
  const today = parseYMD(todayYmd);
  const out: Birthday[] = [];
  for (const m of members) {
    if (!m.birthday) continue;
    const b = parseYMD(m.birthday);
    for (const year of [today.y, today.y + 1]) {
      // Feb 29 birthdays are celebrated Feb 28 in common years.
      const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
      const d = b.m === 2 && b.d === 29 && !leap ? { y: year, m: 2, d: 28 } : { y: year, m: b.m, d: b.d };
      const days = Math.round((Date.UTC(d.y, d.m - 1, d.d) - Date.UTC(today.y, today.m - 1, today.d)) / 86400000);
      if (days >= 0 && days <= withinDays) {
        out.push({ member: m, date: ymdToString(d), daysAway: days, turning: b.y > 1900 ? year - b.y : null });
        break;
      }
    }
  }
  return out.sort((a, b) => a.daysAway - b.daysAway);
}

export async function loadDashboard(ctx: AppContext, layoutId?: string | null): Promise<DashboardData> {
  const supabase = await createUserClient();
  const tz = ctx.household.timezone;
  const settings = parseHouseholdSettings(ctx.household.settings);
  const now = new Date();
  const todayYmd = localParts(now, tz);
  const from = startOfLocalDay(todayYmd, tz);
  const to = startOfLocalDay(addDays(todayYmd, 42), tz);

  let layoutQuery = supabase.from("dashboard_layouts").select("id,name").eq("household_id", ctx.household.id);
  layoutQuery = layoutId ? layoutQuery.eq("id", layoutId) : layoutQuery.eq("is_default", true);
  const [{ occurrences, calendars }, layoutRes, weather, notifRes, listsRes, chores, mealsRes, maintRes] = await Promise.all([
    loadOccurrences(supabase, ctx.household.id, from, to),
    layoutQuery.maybeSingle(),
    readWeather(supabase, ctx.household),
    ctx.can("notifications", "view")
      ? supabase.from("notifications").select("id,title,body,priority,created_at").eq("household_id", ctx.household.id).is("read_at", null).order("created_at", { ascending: false }).limit(20)
      : Promise.resolve({ data: [] }),
    ctx.can("lists", "view")
      ? supabase.from("lists").select("id,name,kind, list_items(id,title,quantity,done_at,position)").eq("household_id", ctx.household.id).is("archived_at", null).order("position").order("created_at").limit(10)
      : Promise.resolve({ data: [] }),
    ctx.can("chores", "view") ? loadChoreBoard(ctx) : Promise.resolve(null),
    ctx.can("meals", "view")
      ? supabase.from("meal_plan_entries").select("date,slot,title, recipes(title)").eq("household_id", ctx.household.id).gte("date", ymdToString(todayYmd)).lte("date", ymdToString(addDays(todayYmd, 1))).limit(20)
      : Promise.resolve({ data: [] }),
    ctx.can("home", "view")
      ? supabase.from("maintenance_tasks").select("id,title,next_due,area,remind_days_before").eq("household_id", ctx.household.id).eq("active", true).order("next_due").limit(30)
      : Promise.resolve({ data: [] }),
  ]);
  const hidden = new Set(calendars.filter((c) => !c.show_on_dashboard).map((c) => c.id));
  const visible = occurrences.filter((o) => !hidden.has(o.calendarId));

  let widgets: WidgetConfig[] = [];
  if (layoutRes.data) {
    const { data } = await supabase.from("dashboard_widgets").select("id,widget_type,col_span,row_span,settings,position").eq("layout_id", layoutRes.data.id).order("position");
    widgets = (data ?? [])
      .filter((w) => isWidgetType(w.widget_type))
      .map((w) => ({ id: w.id, type: w.widget_type as WidgetConfig["type"], colSpan: w.col_span, rowSpan: w.row_span, settings: (w.settings ?? {}) as Record<string, unknown> }));
  }
  const todayKey = ymdToString(todayYmd);
  const tomorrow = startOfLocalDay(addDays(todayYmd, 1), tz);
  const todays = visible.filter((o) => new Date(o.start) < tomorrow);
  return {
    tz,
    clock24h: settings.appearance.clock24h,
    weekStartsOn: settings.appearance.weekStartsOn,
    now: now.toISOString(),
    today: todayKey,
    occurrences: visible,
    conflictsToday: findConflicts(todays.map(toBusy)).length,
    members: ctx.members,
    birthdays: upcomingBirthdays(ctx.members, todayKey),
    weather,
    notifications: notifRes.data ?? [],
    lists: (listsRes.data ?? []).map((l) => {
      const open = l.list_items.filter((i) => !i.done_at).sort((a, b) => a.position - b.position);
      return { id: l.id, name: l.name, kind: l.kind, open: open.length, items: open.slice(0, 12).map(({ id, title, quantity }) => ({ id, title, quantity })) };
    }),
    canTick: ctx.can("lists", "edit"),
    chores,
    maintenance: (maintRes.data ?? []).filter((m) => Date.parse(`${m.next_due}T12:00:00Z`) - m.remind_days_before * 86400_000 <= Date.parse(`${ymdToString(todayYmd)}T12:00:00Z`)).map(({ id, title, next_due, area }) => ({ id, title, next_due, area })),
    canDoMaintenance: ctx.can("home", "edit"),
    meals: (mealsRes.data ?? []).map((m) => ({ date: m.date, slot: m.slot, title: m.recipes?.title ?? m.title ?? "Meal" })),
    choreViewer: { memberId: ctx.member?.id ?? null, deviceId: ctx.deviceId, canEdit: ctx.can("chores", "edit"), canManage: ctx.can("chores", "manage") },
    layout: layoutRes.data ?? null,
    widgets,
    canEditLayout: ctx.can("dashboard", "manage") && !(ctx.isDevice && !ctx.member),
  };
}

export { WIDGETS };
