import "server-only";
import type { AppContext } from "@/lib/session";
import { loadDashboard } from "@/lib/dashboard/data";
import { describeCondition } from "@/lib/weather/codes";
import { fmtDay, fmtTime, localDateKey } from "@/lib/format";
import { buildBriefing, type Briefing } from "./build";

/** Builds today's briefing for the caller from data they're allowed to see (RLS applies). */
export async function loadBriefing(ctx: AppContext): Promise<Briefing> {
  const d = await loadDashboard(ctx);
  const hour = Number(new Date().toLocaleString("en-US", { hour: "numeric", hour12: false, timeZone: d.tz }));
  const w = d.weather.status === "ok" || d.weather.status === "stale" ? d.weather.forecast : null;
  const todays = d.occurrences
    .filter((o) => (o.allDay ? o.startDate! <= d.today && d.today < o.endDate! : localDateKey(o.start, d.tz) === d.today))
    .sort((a, b) => Number(b.allDay) - Number(a.allDay) || a.start.localeCompare(b.start));
  const b = d.chores;
  return buildBriefing({
    householdName: ctx.household.name,
    todayLabel: fmtDay(d.now, d.tz, { weekday: "long", month: "long", day: "numeric" }),
    hour,
    weather: w ? {
      label: describeCondition(w.current.condition).label, current: w.current.temperature,
      high: w.daily.find((x) => x.date === d.today)?.high ?? null, low: w.daily.find((x) => x.date === d.today)?.low ?? null, unit: w.units.temperature,
      rainChance: w.daily.find((x) => x.date === d.today)?.precipitationProbability ?? null,
    } : null,
    events: todays.map((o) => ({ title: o.title, time: o.allDay ? null : fmtTime(o.start, d.tz, d.clock24h) })),
    chores: b ? b.people.map((p) => {
      const left = b.dueToday.filter((c) => c.assigneeId === p.id && !c.done);
      return { person: p.name, left: left.length, titles: left.map((c) => c.title) };
    }) : [],
    anyoneChores: b ? b.dueToday.filter((c) => !c.assigneeId && !c.done).length : 0,
    meals: d.meals.filter((m) => m.date === d.today).sort((x, y) => ["breakfast", "lunch", "dinner", "snack"].indexOf(x.slot) - ["breakfast", "lunch", "dinner", "snack"].indexOf(y.slot)),
    birthdays: d.birthdays.filter((x) => x.daysAway <= 7).map((x) => ({ name: x.member.display_name, daysAway: x.daysAway, turning: x.turning })),
    maintenance: d.maintenance.filter((m) => m.next_due <= d.today).map((m) => ({ title: m.title, overdue: m.next_due < d.today })),
  });
}
