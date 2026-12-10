import Link from "next/link";
import { Bell, ListChecks, Sparkles, UtensilsCrossed, Wrench, Cake, CalendarDays, CalendarRange, Cloud, CloudDrizzle, CloudFog, CloudLightning, CloudRain, CloudSnow, CloudSun, Hourglass, MapPin, Moon, Sun, TriangleAlert, Users } from "lucide-react";
import { Card, CardHeader, EmptyState } from "@/components/ui/card";
import { MemberAvatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { fmtDay, fmtTime, localDateKey } from "@/lib/format";
import { describeCondition, type WeatherIcon } from "@/lib/weather/codes";
import { addDays, parseYMD, ymdToString } from "@/lib/calendar/recurrence";
import { cn } from "@/lib/utils";
import type { DashboardData } from "@/lib/dashboard/data";
import type { DisplayOccurrence } from "@/lib/calendar/occurrences";
import type { WidgetConfig } from "@/lib/dashboard/registry";
import { ClockFace } from "./clock";
import { MarkReadButton } from "./mark-read";
import { TickButton } from "@/components/lists/tick-button";
import { ChoreCard } from "@/components/chores/board";
import { RoutinesBoard } from "@/components/chores/routines";

const ICONS: Record<WeatherIcon, React.ComponentType<{ className?: string }>> = { sun: Sun, moon: Moon, partly: CloudSun, cloud: Cloud, fog: CloudFog, drizzle: CloudDrizzle, rain: CloudRain, snow: CloudSnow, storm: CloudLightning };

export function Widget({ w, d }: { w: WidgetConfig; d: DashboardData }) {
  switch (w.type) {
    case "clock": return <ClockWidget d={d} />;
    case "weather": return <WeatherWidget d={d} w={w} />;
    case "today": return <TodayWidget d={d} />;
    case "week": return <WeekWidget d={d} />;
    case "month": return <MonthWidget d={d} />;
    case "upcoming": return <UpcomingWidget d={d} />;
    case "family": return <FamilyWidget d={d} />;
    case "birthdays": return <BirthdaysWidget d={d} />;
    case "countdowns": return <CountdownsWidget d={d} />;
    case "notifications": return <NotificationsWidget d={d} />;
    case "lists": return <ListsWidget d={d} />;
    case "chores": return <ChoresWidget d={d} />;
    case "meals": return <MealsWidget d={d} />;
    case "routines": return <RoutinesWidget d={d} />;
    case "maintenance": return <MaintenanceWidget d={d} />;
  }
}

const Shell = ({ children, className }: { children: React.ReactNode; className?: string }) => <Card className={cn("flex h-full min-h-0 flex-col overflow-hidden", className)}>{children}</Card>;

function ClockWidget({ d }: { d: DashboardData }) {
  return (
    <Shell className="justify-center bg-accent text-accent-ink border-transparent">
      <ClockFace tz={d.tz} h24={d.clock24h} initial={d.now} />
    </Shell>
  );
}

function WeatherWidget({ d, w }: { d: DashboardData; w: WidgetConfig }) {
  const wv = d.weather;
  if (wv.status === "not_configured") {
    return <Shell><CardHeader title="Weather" icon={<Sun className="h-4 w-4" />} /><EmptyState title="Weather comes from Home Assistant">Connect Home Assistant (with a weather entity) to show it here. <Link className="font-semibold text-accent underline" href="/smart-home">Smart home</Link></EmptyState></Shell>;
  }
  if (wv.status === "unavailable") {
    return <Shell><CardHeader title="Weather" icon={<Cloud className="h-4 w-4" />} /><EmptyState title="Weather is unavailable right now">{wv.reason}</EmptyState></Shell>;
  }
  const c = wv.forecast.current;
  const { label, icon } = describeCondition(c.condition);
  const Icon = ICONS[icon];
  const unit = wv.forecast.units.temperature;
  const days = wv.forecast.daily.slice(0, w.colSpan >= 6 ? 6 : 4);
  const deg = (n: number | null) => (n == null ? "–" : `${Math.round(n)}°`);
  return (
    <Shell>
      <CardHeader title={wv.place ?? "Weather"} icon={<MapPin className="h-4 w-4" />} action={wv.status === "stale" ? <Badge tone="warning">Updated {fmtTime(wv.fetchedAt, d.tz)}</Badge> : undefined} />
      <div className="flex items-center gap-4 px-5">
        <Icon className="h-14 w-14 shrink-0 text-warm" />
        <div>
          <p className="font-display text-5xl tabular leading-none">{deg(c.temperature)}<span className="sr-only">{unit}</span></p>
          <p className="mt-1 text-muted">{label}{c.apparentTemperature != null ? ` · feels ${deg(c.apparentTemperature)}` : c.humidity != null ? ` · ${Math.round(c.humidity)}% humidity` : ""}</p>
        </div>
      </div>
      <ul className="mt-auto grid gap-1 px-4 pb-4 pt-3" style={{ gridTemplateColumns: `repeat(${days.length}, minmax(0,1fr))` }}>
        {days.map((day) => {
          const dd = describeCondition(day.condition);
          const DI = ICONS[dd.icon];
          const pop = day.precipitationProbability;
          return (
            <li key={day.date} className="flex flex-col items-center gap-1 rounded-xl py-1 text-sm">
              <span className="font-semibold text-muted">{day.date === d.today ? "Today" : fmtDay(`${day.date}T12:00:00Z`, "UTC", { weekday: "short" })}</span>
              <DI className="h-6 w-6" aria-label={dd.label} />
              <span className="tabular"><strong>{deg(day.high)}</strong> <span className="text-muted">{deg(day.low)}</span></span>
              {pop != null && pop >= 30 && <span className="text-xs text-info">{pop}%</span>}
            </li>
          );
        })}
      </ul>
    </Shell>
  );
}

function EventLine({ o, d, showDay }: { o: DisplayOccurrence; d: DashboardData; showDay?: boolean }) {
  const people = o.memberIds.map((id) => d.members.find((m) => m.id === id)).filter(Boolean);
  return (
    <li className="flex items-stretch gap-3 rounded-2xl px-2 py-2 hover:bg-ink/[0.03]">
      <span className="w-1.5 shrink-0 rounded-full" style={{ backgroundColor: o.color }} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-[1.05rem] font-semibold leading-snug">{o.title}</p>
        <p className="truncate text-sm text-muted">
          {showDay && `${fmtDay(o.start, d.tz, { weekday: "short", month: "short", day: "numeric" })} · `}
          {o.allDay ? "All day" : `${fmtTime(o.start, d.tz, d.clock24h)} – ${fmtTime(o.end, d.tz, d.clock24h)}`}
          {o.location && ` · ${o.location}`}
        </p>
      </div>
      <div className="flex -space-x-2 self-center">
        {people.slice(0, 4).map((m) => <MemberAvatar key={m!.id} name={m!.display_name} color={m!.color} emoji={m!.avatar_emoji} size="sm" ring />)}
      </div>
    </li>
  );
}

function TodayWidget({ d }: { d: DashboardData }) {
  const unique = d.occurrences.filter((o) =>
    o.allDay ? o.startDate! <= d.today && o.endDate! > d.today : localDateKey(o.start, d.tz) <= d.today && localDateKey(new Date(new Date(o.end).getTime() - 1), d.tz) >= d.today,
  );
  const now = new Date(d.now);
  const upcoming = unique.filter((o) => o.allDay || new Date(o.end) > now);
  const done = unique.length - upcoming.length;
  return (
    <Shell>
      <CardHeader title="Today" icon={<CalendarDays className="h-4 w-4" />} action={d.conflictsToday > 0 ? <Badge tone="warning"><TriangleAlert className="h-3.5 w-3.5" />{d.conflictsToday} overlap{d.conflictsToday > 1 ? "s" : ""}</Badge> : <Link href="/calendar?view=day" className="text-sm font-semibold text-accent">Open</Link>} />
      {upcoming.length === 0 ? (
        <EmptyState icon={<CalendarDays className="h-8 w-8" />} title={done ? "That's everything for today" : "Nothing scheduled today"} />
      ) : (
        <ul className="min-h-0 flex-1 space-y-0.5 overflow-y-auto px-3 pb-3 no-scrollbar">{upcoming.map((o) => <EventLine key={o.key} o={o} d={d} />)}</ul>
      )}
      {done > 0 && upcoming.length > 0 && <p className="px-5 pb-3 text-xs text-muted">{done} earlier event{done > 1 ? "s" : ""} finished</p>}
    </Shell>
  );
}

function WeekWidget({ d }: { d: DashboardData }) {
  const start = parseYMD(d.today);
  const days = Array.from({ length: 7 }, (_, i) => ymdToString(addDays(start, i)));
  return (
    <Shell>
      <CardHeader title="This week" icon={<CalendarRange className="h-4 w-4" />} action={<Link href="/calendar?view=week" className="text-sm font-semibold text-accent">Open</Link>} />
      <div className="grid min-h-0 flex-1 grid-cols-7 gap-1.5 px-3 pb-3">
        {days.map((day) => {
          const items = d.occurrences.filter((o) => (o.allDay ? o.startDate! <= day && o.endDate! > day : localDateKey(o.start, d.tz) === day));
          const isToday = day === d.today;
          return (
            <div key={day} className={cn("flex min-h-0 flex-col rounded-2xl p-1.5", isToday ? "bg-accent-soft" : "bg-ink/[0.025]")}>
              <p className="px-1 text-center text-xs font-semibold uppercase tracking-wide text-muted">{fmtDay(`${day}T12:00:00Z`, "UTC", { weekday: "short" })}</p>
              <p className={cn("mb-1 text-center font-display text-xl", isToday && "text-accent")}>{Number(day.slice(8))}</p>
              <ul className="min-h-0 flex-1 space-y-1 overflow-hidden">
                {items.slice(0, 6).map((o) => (
                  <li key={o.key} className="truncate rounded-lg px-1.5 py-1 text-[0.72rem] font-medium leading-tight" style={{ backgroundColor: `${o.color}22`, borderLeft: `3px solid ${o.color}` }}>
                    {!o.allDay && <span className="block text-[0.65rem] text-muted">{fmtTime(o.start, d.tz, d.clock24h)}</span>}
                    {o.title}
                  </li>
                ))}
                {items.length > 6 && <li className="px-1 text-[0.7rem] text-muted">+{items.length - 6} more</li>}
              </ul>
            </div>
          );
        })}
      </div>
    </Shell>
  );
}

function MonthWidget({ d }: { d: DashboardData }) {
  const t = parseYMD(d.today);
  const first = { y: t.y, m: t.m, d: 1 };
  const firstDow = new Date(Date.UTC(t.y, t.m - 1, 1)).getUTCDay();
  const lead = (firstDow - d.weekStartsOn + 7) % 7;
  const gridStart = addDays(first, -lead);
  const cells = Array.from({ length: 42 }, (_, i) => addDays(gridStart, i));
  const counts = new Map<string, string[]>();
  for (const o of d.occurrences) {
    const k = o.allDay ? o.startDate! : localDateKey(o.start, d.tz);
    counts.set(k, [...(counts.get(k) ?? []), o.color]);
  }
  const names = d.weekStartsOn === 1 ? ["M", "T", "W", "T", "F", "S", "S"] : ["S", "M", "T", "W", "T", "F", "S"];
  return (
    <Shell>
      <CardHeader title={fmtDay(`${d.today}T12:00:00Z`, "UTC", { month: "long", year: "numeric" })} icon={<CalendarDays className="h-4 w-4" />} action={<Link href="/calendar?view=month" className="text-sm font-semibold text-accent">Open</Link>} />
      <div className="grid flex-1 grid-cols-7 gap-y-1 px-4 pb-4 text-center text-sm">
        {names.map((n, i) => <span key={i} className="text-xs font-semibold text-muted">{n}</span>)}
        {cells.map((c) => {
          const key = ymdToString(c);
          const dots = counts.get(key) ?? [];
          return (
            <span key={key} className={cn("flex flex-col items-center justify-center rounded-full", c.m !== t.m && "text-muted/50", key === d.today && "bg-accent text-accent-ink font-semibold")}>
              <span className="tabular">{c.d}</span>
              <span className="flex h-1.5 gap-0.5">{dots.slice(0, 3).map((col, i) => <span key={i} className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: key === d.today ? "currentColor" : col }} />)}</span>
            </span>
          );
        })}
      </div>
    </Shell>
  );
}

function UpcomingWidget({ d }: { d: DashboardData }) {
  const now = new Date(d.now);
  const items = d.occurrences.filter((o) => !o.allDay && new Date(o.start) > now).slice(0, 8);
  return (
    <Shell>
      <CardHeader title="Coming up" icon={<CalendarRange className="h-4 w-4" />} />
      {items.length === 0 ? <EmptyState title="Nothing coming up" /> : <ul className="min-h-0 flex-1 space-y-0.5 overflow-y-auto px-3 pb-3 no-scrollbar">{items.map((o) => <EventLine key={o.key} o={o} d={d} showDay />)}</ul>}
    </Shell>
  );
}

function FamilyWidget({ d }: { d: DashboardData }) {
  const now = new Date(d.now);
  const people = d.members.filter((m) => m.kind === "person");
  return (
    <Shell>
      <CardHeader title="Family" icon={<Users className="h-4 w-4" />} />
      <ul className="grid min-h-0 flex-1 auto-rows-min gap-2 overflow-y-auto px-4 pb-4 no-scrollbar" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(9.5rem, 1fr))" }}>
        {people.map((m) => {
          const next = d.occurrences.find((o) => !o.allDay && o.memberIds.includes(m.id) && new Date(o.end) > now);
          return (
            <li key={m.id} className="flex items-center gap-2.5 rounded-2xl bg-ink/[0.03] p-2">
              <MemberAvatar name={m.display_name} color={m.color} emoji={m.avatar_emoji} />
              <div className="min-w-0">
                <p className="truncate font-semibold">{m.display_name}</p>
                <p className="truncate text-xs text-muted">{next ? `${new Date(next.start) <= now ? "Now" : localDateKey(next.start, d.tz) === d.today ? fmtTime(next.start, d.tz, d.clock24h) : fmtDay(next.start, d.tz, { weekday: "short" })}: ${next.title}` : "Free"}</p>
              </div>
            </li>
          );
        })}
      </ul>
    </Shell>
  );
}

function BirthdaysWidget({ d }: { d: DashboardData }) {
  return (
    <Shell>
      <CardHeader title="Birthdays" icon={<Cake className="h-4 w-4" />} />
      {d.birthdays.length === 0 ? (
        <EmptyState title="No birthdays in the next 60 days">{d.members.some((m) => m.birthday) ? null : "Add birthdays to family profiles."}</EmptyState>
      ) : (
        <ul className="space-y-1 px-4 pb-4">
          {d.birthdays.slice(0, 5).map((b) => (
            <li key={b.member.id} className="flex items-center gap-3 py-1">
              <MemberAvatar name={b.member.display_name} color={b.member.color} emoji={b.member.avatar_emoji} size="sm" />
              <div className="flex-1">
                <p className="font-semibold">{b.member.display_name}{b.turning !== null && b.member.kind === "person" && <span className="font-normal text-muted"> turns {b.turning}</span>}</p>
                <p className="text-sm text-muted">{fmtDay(`${b.date}T12:00:00Z`, "UTC", { weekday: "short", month: "short", day: "numeric" })}</p>
              </div>
              <Badge tone={b.daysAway === 0 ? "accent" : "neutral"}>{b.daysAway === 0 ? "Today! 🎉" : b.daysAway === 1 ? "Tomorrow" : `${b.daysAway} days`}</Badge>
            </li>
          ))}
        </ul>
      )}
    </Shell>
  );
}

function CountdownsWidget({ d }: { d: DashboardData }) {
  const seen = new Set<string>();
  const items = d.occurrences.filter((o) => (o.category === "countdown" || o.category === "vacation" || o.category === "holiday") && localDateKey(o.start, d.tz) >= d.today && !seen.has(o.eventId) && seen.add(o.eventId)).slice(0, 4);
  const days = (o: DisplayOccurrence) => Math.round((Date.parse(`${o.allDay ? o.startDate : localDateKey(o.start, d.tz)}T00:00:00Z`) - Date.parse(`${d.today}T00:00:00Z`)) / 86400000);
  return (
    <Shell>
      <CardHeader title="Countdowns" icon={<Hourglass className="h-4 w-4" />} />
      {items.length === 0 ? (
        <EmptyState title="No countdowns yet">Give an event the “Countdown”, “Vacation” or “Holiday” category.</EmptyState>
      ) : (
        <ul className="grid flex-1 gap-2 px-4 pb-4" style={{ gridTemplateColumns: `repeat(${Math.min(items.length, 2)}, minmax(0,1fr))` }}>
          {items.map((o) => (
            <li key={o.key} className="flex flex-col justify-center rounded-2xl p-3" style={{ backgroundColor: `${o.color}1f` }}>
              <p className="font-display text-4xl tabular">{days(o)}</p>
              <p className="text-sm text-muted">{days(o) === 1 ? "day" : "days"} until</p>
              <p className="truncate font-semibold">{o.title}</p>
            </li>
          ))}
        </ul>
      )}
    </Shell>
  );
}

function NotificationsWidget({ d }: { d: DashboardData }) {
  return (
    <Shell>
      <CardHeader title="Reminders" icon={<Bell className="h-4 w-4" />} />
      {d.notifications.length === 0 ? (
        <EmptyState title="You're all caught up" />
      ) : (
        <ul className="min-h-0 flex-1 space-y-1 overflow-y-auto px-4 pb-4 no-scrollbar">
          {d.notifications.map((n) => (
            <li key={n.id} className={cn("flex items-start gap-3 rounded-2xl p-3", n.priority === "high" || n.priority === "urgent" ? "bg-warning-soft" : "bg-ink/[0.03]")}>
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{n.title}</p>
                {n.body && <p className="text-sm text-muted">{n.body}</p>}
              </div>
              <MarkReadButton id={n.id} />
            </li>
          ))}
        </ul>
      )}
    </Shell>
  );
}

function ListsWidget({ d }: { d: DashboardData }) {
  const lists = d.lists.filter((l) => l.open > 0).slice(0, 3);
  return (
    <Shell>
      <CardHeader title="Lists" icon={<ListChecks className="h-4 w-4" />} action={<Link href="/lists" className="text-sm font-semibold text-accent">Open</Link>} />
      {lists.length === 0 ? (
        <EmptyState title={d.lists.length ? "Everything's ticked off" : "No lists yet"} />
      ) : (
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 pb-4 no-scrollbar">
          {lists.map((l) => (
            <section key={l.id} aria-label={l.name}>
              <Link href={`/lists/${l.id}`} className="mb-1 flex items-baseline justify-between gap-2 font-semibold">
                <span className="truncate">{l.name}</span><span className="shrink-0 text-xs text-muted">{l.open} to go</span>
              </Link>
              <ul className="space-y-1">
                {l.items.map((i) => (
                  <li key={i.id} className="flex items-center gap-3 rounded-2xl bg-ink/[0.03] p-2">
                    <TickButton id={i.id} title={i.title} disabled={!d.canTick} />
                    <span className="min-w-0 flex-1 truncate">{i.title}{i.quantity && <span className="text-muted"> · {i.quantity}</span>}</span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </Shell>
  );
}

function ChoresWidget({ d }: { d: DashboardData }) {
  const b = d.chores;
  const left = b ? b.dueToday.filter((c) => !c.done) : [];
  const shown = b ? [...left, ...b.dueToday.filter((c) => c.done)].slice(0, 12) : [];
  return (
    <Shell>
      <CardHeader title="Chores" icon={<Sparkles className="h-4 w-4" />} action={<Link href="/chores" className="text-sm font-semibold text-accent">{left.length ? `${left.length} left` : "Open"}</Link>} />
      {!b || shown.length === 0 ? <EmptyState title="No chores today" /> : (
        <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4 no-scrollbar">
          <ul className="space-y-2">
            {shown.map((c) => {
              const who = b.people.find((p) => p.id === c.assigneeId);
              return <ChoreCard key={c.id} c={who ? { ...c, title: `${c.title} · ${who.name}` } : c} people={b.people} viewer={d.choreViewer} />;
            })}
          </ul>
        </div>
      )}
    </Shell>
  );
}

const SLOT_ORDER = ["breakfast", "lunch", "dinner", "snack"];
function MealsWidget({ d }: { d: DashboardData }) {
  const tomorrow = ymdToString(addDays(parseYMD(d.today), 1));
  const days = [{ key: d.today, label: "Today" }, { key: tomorrow, label: "Tomorrow" }];
  return (
    <Shell>
      <CardHeader title="Meals" icon={<UtensilsCrossed className="h-4 w-4" />} action={<Link href="/meals" className="text-sm font-semibold text-accent">Plan</Link>} />
      {d.meals.length === 0 ? <EmptyState title="Nothing planned yet" /> : (
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 pb-4 no-scrollbar">
          {days.map((day) => {
            const meals = d.meals.filter((m) => m.date === day.key).sort((a, b) => SLOT_ORDER.indexOf(a.slot) - SLOT_ORDER.indexOf(b.slot));
            return (
              <section key={day.key} aria-label={day.label}>
                <p className="text-xs font-semibold uppercase tracking-wide text-muted">{day.label}</p>
                {meals.length === 0 ? <p className="text-sm text-muted">Nothing planned</p> : (
                  <ul>{meals.map((m, i) => <li key={i} className="flex gap-2"><span className="w-20 shrink-0 text-sm capitalize text-muted">{m.slot}</span><span className="font-semibold">{m.title}</span></li>)}</ul>
                )}
              </section>
            );
          })}
        </div>
      )}
    </Shell>
  );
}

function RoutinesWidget({ d }: { d: DashboardData }) {
  return (
    <Shell>
      <CardHeader title="Routines" icon={<ListChecks className="h-4 w-4" />} />
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4 no-scrollbar">
        {d.chores ? <RoutinesBoard board={d.chores} viewer={d.choreViewer} large /> : <EmptyState title="No routines" />}
      </div>
    </Shell>
  );
}

function MaintenanceWidget({ d }: { d: DashboardData }) {
  return (
    <Shell>
      <CardHeader title="House care" icon={<Wrench className="h-4 w-4" />} action={<Link href="/house" className="text-sm font-semibold text-accent">Open</Link>} />
      {d.maintenance.length === 0 ? <EmptyState title="Nothing due soon" /> : (
        <ul className="min-h-0 flex-1 space-y-1 overflow-y-auto px-4 pb-4 no-scrollbar">
          {d.maintenance.map((m) => {
            const days = Math.round((Date.parse(`${m.next_due}T12:00:00Z`) - Date.parse(`${d.today}T12:00:00Z`)) / 86400_000);
            return (
              <li key={m.id} className={cn("rounded-2xl p-3", days < 0 ? "bg-danger-soft" : "bg-ink/[0.03]")}>
                <p className="font-semibold">{m.title}</p>
                <p className="text-sm text-muted">{[m.area, days < 0 ? `${-days} ${days === -1 ? "day" : "days"} overdue` : days === 0 ? "Due today" : `Due in ${days} ${days === 1 ? "day" : "days"}`].filter(Boolean).join(" · ")}</p>
              </li>
            );
          })}
        </ul>
      )}
    </Shell>
  );
}
