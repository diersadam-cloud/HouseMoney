import { requirePermission } from "@/lib/session";
import { createUserClient } from "@/lib/supabase/server";
import { loadHiddenBusy, loadOccurrences } from "@/lib/calendar/queries";
import { addDays, localParts, parseYMD, startOfLocalDay, ymdToString, type YMD } from "@/lib/calendar/recurrence";
import { parseHouseholdSettings } from "@/lib/settings";
import { CalendarView, type View } from "@/components/calendar/calendar-view";

export const metadata = { title: "Calendar" };

export default async function CalendarPage({ searchParams }: { searchParams: Promise<{ view?: string; date?: string; q?: string }> }) {
  const ctx = await requirePermission("calendar", "view");
  const sp = await searchParams;
  const tz = ctx.household.timezone;
  const settings = parseHouseholdSettings(ctx.household.settings);
  const today = ymdToString(localParts(new Date(), tz));
  const view: View = (["day", "week", "month", "agenda"] as const).find((v) => v === sp.view) ?? "week";
  let anchor: YMD;
  try {
    anchor = parseYMD(sp.date && /^\d{4}-\d{2}-\d{2}$/.test(sp.date) ? sp.date : today);
  } catch {
    anchor = parseYMD(today);
  }
  const query = (sp.q ?? "").slice(0, 100);
  let rangeStart: YMD = anchor;
  let days = 1;
  if (view === "week") {
    const dow = new Date(Date.UTC(anchor.y, anchor.m - 1, anchor.d)).getUTCDay();
    rangeStart = addDays(anchor, -((dow - settings.appearance.weekStartsOn + 7) % 7));
    days = 7;
  } else if (view === "month") {
    const first = { y: anchor.y, m: anchor.m, d: 1 };
    const dow = new Date(Date.UTC(first.y, first.m - 1, 1)).getUTCDay();
    rangeStart = addDays(first, -((dow - settings.appearance.weekStartsOn + 7) % 7));
    days = 42;
  } else if (view === "agenda") {
    rangeStart = query ? addDays(anchor, -90) : anchor;
    days = query ? 455 : 30;
  }
  const from = startOfLocalDay(rangeStart, tz);
  const to = startOfLocalDay(addDays(rangeStart, days), tz);
  const supabase = await createUserClient();
  const [{ occurrences, calendars }, hiddenBusy] = await Promise.all([loadOccurrences(supabase, ctx.household.id, from, to), loadHiddenBusy(supabase, ctx.household.id, from, to)]);
  return (
    <CalendarView
      view={view}
      date={ymdToString(anchor)}
      rangeStart={ymdToString(rangeStart)}
      days={days}
      tz={tz}
      h24={settings.appearance.clock24h}
      weekStartsOn={settings.appearance.weekStartsOn}
      dayStartHour={settings.calendar.dayStartHour}
      dayEndHour={settings.calendar.dayEndHour}
      today={today}
      occurrences={occurrences}
      hiddenBusy={hiddenBusy}
      calendars={calendars}
      members={ctx.members.map((m) => ({ id: m.id, display_name: m.display_name, color: m.color, avatar_emoji: m.avatar_emoji, kind: m.kind }))}
      canCreate={ctx.can("calendar", "create") && calendars.some((c) => !c.read_only)}
      canDelete={ctx.can("calendar", "delete")}
      defaultReminder={settings.calendar.defaultReminderMinutes}
      query={query}
      myMemberId={ctx.member?.id ?? null}
    />
  );
}
