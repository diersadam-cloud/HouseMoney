"use client";
import { useEffect, useId, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { DndContext, PointerSensor, TouchSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { ChevronLeft, ChevronRight, Clock, Lock, Plus, Repeat, Search, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Alert, Badge } from "@/components/ui/badge";
import { MemberAvatar } from "@/components/ui/avatar";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Input, Select } from "@/components/ui/field";
import { EventDialog, toLocalInput, type MemberLite } from "./event-dialog";
import { addDays, localParts, parseYMD, ymdToString, zonedToInstant, type YMD } from "@/lib/calendar/recurrence";
import { toBusy, type CalendarRow, type DisplayOccurrence } from "@/lib/calendar/occurrences";
import type { BusyItem } from "@/lib/calendar/conflicts";
import { fmtDay, fmtTime, localDateKey } from "@/lib/format";
import { findTimeAction, moveOccurrenceAction } from "@/modules/calendar/actions";
import { cn } from "@/lib/utils";

export type View = "day" | "week" | "month" | "agenda";
const HOUR_PX = 64;

export interface CalendarViewProps {
  view: View;
  date: string; // anchor YYYY-MM-DD
  rangeStart: string; // YYYY-MM-DD
  days: number;
  tz: string;
  h24: boolean;
  weekStartsOn: 0 | 1;
  dayStartHour: number;
  dayEndHour: number;
  today: string;
  occurrences: DisplayOccurrence[];
  hiddenBusy: BusyItem[];
  calendars: CalendarRow[];
  members: MemberLite[];
  canCreate: boolean;
  canDelete: boolean;
  defaultReminder: number | null;
  query: string;
  myMemberId: string | null;
}

export function CalendarView(p: CalendarViewProps) {
  const router = useRouter();
  const [memberFilter, setMemberFilter] = useState<string[]>([]);
  const [hiddenCals, setHiddenCals] = useState<string[]>([]);
  const [editing, setEditing] = useState<DisplayOccurrence | null>(null);
  const [creating, setCreating] = useState<{ start: string; end: string; allDay?: boolean } | null>(null);
  const [finding, setFinding] = useState(false);
  const [moveError, setMoveError] = useState<string>();
  const [, startMove] = useTransition();
  const [q, setQ] = useState(p.query);

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("fh.cal.hidden") ?? "[]");
      // Client-only preference, read after hydration to avoid a server/client mismatch.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      if (Array.isArray(saved)) setHiddenCals(saved.filter((x) => typeof x === "string"));
    } catch { /* ignore corrupt local preference */ }
  }, []);
  const toggleCal = (id: string) => setHiddenCals((cur) => {
    const next = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id];
    localStorage.setItem("fh.cal.hidden", JSON.stringify(next));
    return next;
  });

  const visible = useMemo(() => p.occurrences.filter((o) => !hiddenCals.includes(o.calendarId) && (memberFilter.length === 0 || o.memberIds.some((m) => memberFilter.includes(m)))), [p.occurrences, hiddenCals, memberFilter]);
  const busy = useMemo(() => [...p.occurrences.map(toBusy), ...p.hiddenBusy], [p.occurrences, p.hiddenBusy]);

  const nav = (params: Record<string, string>) => {
    const sp = new URLSearchParams({ view: p.view, date: p.date, ...(p.query ? { q: p.query } : {}), ...params });
    for (const [k, v] of [...sp.entries()]) if (!v) sp.delete(k);
    router.push(`/calendar?${sp}`);
  };
  const step = (dir: 1 | -1) => {
    const d = parseYMD(p.date);
    const next = p.view === "day" ? addDays(d, dir) : p.view === "week" ? addDays(d, 7 * dir) : p.view === "agenda" ? addDays(d, 30 * dir) : { y: d.m + dir > 12 ? d.y + 1 : d.m + dir < 1 ? d.y - 1 : d.y, m: ((d.m - 1 + dir + 12) % 12) + 1, d: 1 };
    nav({ date: ymdToString(next) });
  };
  const title = p.view === "month" ? fmtDay(`${p.date}T12:00:00Z`, "UTC", { month: "long", year: "numeric" })
    : p.view === "day" ? fmtDay(`${p.date}T12:00:00Z`, "UTC", { weekday: "long", month: "long", day: "numeric" })
    : `${fmtDay(`${p.rangeStart}T12:00:00Z`, "UTC", { month: "short", day: "numeric" })} – ${fmtDay(`${ymdToString(addDays(parseYMD(p.rangeStart), p.days - 1))}T12:00:00Z`, "UTC", { month: "short", day: "numeric", year: "numeric" })}`;

  const createAt = (dayKey: string, minutes: number | null) => {
    if (!p.canCreate) return;
    if (minutes === null) return setCreating({ start: `${dayKey}T09:00`, end: `${dayKey}T10:00`, allDay: true });
    const hh = Math.floor(minutes / 60), mm = minutes % 60;
    const start = `${dayKey}T${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
    const endMin = Math.min(minutes + 60, 23 * 60 + 59);
    setCreating({ start, end: `${dayKey}T${String(Math.floor(endMin / 60)).padStart(2, "0")}:${String(endMin % 60).padStart(2, "0")}` });
  };

  const onMove = (o: DisplayOccurrence, dayShift: number, minuteShift: number) => {
    if (o.readOnly || (dayShift === 0 && minuteShift === 0)) return;
    const lp = localParts(new Date(o.start), p.tz);
    const day = addDays(lp, dayShift);
    const newStart = zonedToInstant({ ...day, hh: lp.hh, mm: lp.mm, ss: 0 }, p.tz).getTime() + minuteShift * 60000;
    const dur = new Date(o.end).getTime() - new Date(o.start).getTime();
    startMove(async () => {
      const r = await moveOccurrenceAction({ eventId: o.eventId, version: o.version, originalStart: o.originalStart, newStart: new Date(newStart).toISOString(), newEnd: new Date(newStart + dur).toISOString(), recurring: o.recurring });
      setMoveError(r.error);
      router.refresh();
    });
  };

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1">
          <Button variant="secondary" size="icon" onClick={() => step(-1)} aria-label="Previous"><ChevronLeft className="h-5 w-5" /></Button>
          <Button variant="secondary" onClick={() => nav({ date: p.today })}>Today</Button>
          <Button variant="secondary" size="icon" onClick={() => step(1)} aria-label="Next"><ChevronRight className="h-5 w-5" /></Button>
        </div>
        <h1 className="mx-2 text-2xl sm:text-3xl">{p.query ? `Results for “${p.query}”` : title}</h1>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <div className="flex rounded-full border border-line bg-card p-1" role="tablist" aria-label="View">
            {(["day", "week", "month", "agenda"] as View[]).map((v) => (
              <button key={v} role="tab" aria-selected={p.view === v} onClick={() => nav({ view: v, q: "" })} className={cn("h-10 rounded-full px-4 text-sm font-semibold capitalize", p.view === v ? "bg-accent text-accent-ink" : "text-muted hover:text-ink")}>{v}</button>
            ))}
          </div>
          <Button variant="secondary" onClick={() => setFinding(true)}><Users className="h-4 w-4" />Find a time</Button>
          {p.canCreate && <Button onClick={() => { const now = localParts(new Date(), p.tz); createAt(p.view === "day" ? p.date : p.today, Math.min(22 * 60, (now.hh + 1) * 60)); }}><Plus className="h-5 w-5" />New event</Button>}
        </div>
      </div>

      <div className="mb-5 flex flex-wrap items-center gap-2">
        {p.members.filter((m) => m.kind === "person").map((m) => {
          const on = memberFilter.includes(m.id);
          return (
            <button key={m.id} type="button" aria-pressed={on} onClick={() => setMemberFilter((cur) => (on ? cur.filter((x) => x !== m.id) : [...cur, m.id]))}
              className={cn("flex h-11 items-center gap-2 rounded-full border-2 pl-1 pr-3 text-sm font-semibold", on ? "border-transparent text-white" : "border-line bg-card")} style={on ? { backgroundColor: m.color } : undefined}>
              <MemberAvatar name={m.display_name} color={m.color} emoji={m.avatar_emoji} size="sm" />{m.display_name}
            </button>
          );
        })}
        {memberFilter.length > 0 && <Button variant="ghost" size="sm" onClick={() => setMemberFilter([])}>Everyone</Button>}
        <form className="ml-auto flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); nav({ view: "agenda", q }); }} role="search">
          <label className="sr-only" htmlFor="cal-search">Search events</label>
          <Input id="cal-search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search events" className="h-11 w-48 sm:w-60" />
          <Button type="submit" variant="secondary" size="icon-sm" aria-label="Search"><Search className="h-4 w-4" /></Button>
        </form>
      </div>

      <div className="mb-4 flex flex-wrap gap-2">
        {p.calendars.map((c) => (
          <label key={c.id} className="flex h-9 cursor-pointer items-center gap-2 rounded-full bg-card px-3 text-sm shadow-sm">
            <input type="checkbox" checked={!hiddenCals.includes(c.id)} onChange={() => toggleCal(c.id)} className="h-4 w-4" style={{ accentColor: c.color }} />
            <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: c.color }} />{c.name}
            {c.read_only && <Lock className="h-3 w-3 text-muted" aria-label="Read only" />}
          </label>
        ))}
      </div>

      {moveError && <Alert tone="danger" className="mb-4">{moveError}</Alert>}

      {(p.view === "week" || p.view === "day") && <TimeGrid {...p} occurrences={visible} onOpen={setEditing} onCreate={createAt} onMove={onMove} />}
      {p.view === "month" && <MonthGrid {...p} occurrences={visible} onOpen={setEditing} onDay={(d) => nav({ view: "day", date: d })} onCreate={(d) => createAt(d, null)} />}
      {p.view === "agenda" && <Agenda {...p} occurrences={visible} onOpen={setEditing} />}

      <EventDialog open={Boolean(editing || creating)} onOpenChange={(o) => { if (!o) { setEditing(null); setCreating(null); } }} tz={p.tz} calendars={p.calendars} members={p.members}
        occurrence={editing} defaults={creating ? { ...creating, memberIds: p.myMemberId ? [p.myMemberId] : [] } : undefined} busy={busy} defaultReminder={p.defaultReminder} canDelete={p.canDelete} onSaved={() => router.refresh()} />
      <FindTime open={finding} onOpenChange={setFinding} members={p.members} tz={p.tz} h24={p.h24} onPick={(s, e) => { setFinding(false); setCreating({ start: toLocalInput(s, p.tz), end: toLocalInput(e, p.tz) }); }} />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Week / day time grid
// ---------------------------------------------------------------------------
interface Positioned { o: DisplayOccurrence; top: number; height: number; col: number; cols: number }

function layoutDay(items: DisplayOccurrence[], dayKey: string, tz: string, startHour: number): Positioned[] {
  const dayStart = zonedToInstant({ ...parseYMD(dayKey), hh: 0, mm: 0, ss: 0 }, tz).getTime();
  const dayEnd = zonedToInstant({ ...addDays(parseYMD(dayKey), 1), hh: 0, mm: 0, ss: 0 }, tz).getTime();
  const spans = items.map((o) => {
    const s = Math.max(new Date(o.start).getTime(), dayStart), e = Math.min(new Date(o.end).getTime(), dayEnd);
    return { o, s, e: Math.max(e, s + 20 * 60000) };
  }).sort((a, b) => a.s - b.s || b.e - a.e);
  const out: Positioned[] = [];
  let cluster: (typeof spans[number] & { col: number })[] = [];
  let clusterEnd = 0;
  const flush = () => {
    const cols = Math.max(1, ...cluster.map((c) => c.col + 1));
    for (const c of cluster) {
      const minsFromStart = (c.s - dayStart) / 60000 - startHour * 60;
      out.push({ o: c.o, top: (minsFromStart / 60) * HOUR_PX, height: Math.max(26, ((c.e - c.s) / 3600000) * HOUR_PX - 2), col: c.col, cols });
    }
    cluster = [];
  };
  for (const sp of spans) {
    if (cluster.length && sp.s >= clusterEnd) flush();
    const used = new Set(cluster.filter((c) => c.e > sp.s).map((c) => c.col));
    let col = 0;
    while (used.has(col)) col++;
    cluster.push({ ...sp, col });
    clusterEnd = Math.max(clusterEnd, sp.e);
  }
  if (cluster.length) flush();
  return out;
}

function TimeGrid(p: CalendarViewProps & { onOpen: (o: DisplayOccurrence) => void; onCreate: (day: string, minutes: number | null) => void; onMove: (o: DisplayOccurrence, dayShift: number, minuteShift: number) => void }) {
  const dayKeys = Array.from({ length: p.days }, (_, i) => ymdToString(addDays(parseYMD(p.rangeStart), i)));
  const timed = p.occurrences.filter((o) => !o.allDay);
  const allDay = p.occurrences.filter((o) => o.allDay);
  const earliest = Math.min(p.dayStartHour, ...timed.map((o) => localParts(new Date(o.start), p.tz).hh));
  const latest = Math.max(p.dayEndHour, ...timed.map((o) => { const lp = localParts(new Date(o.end), p.tz); return lp.hh + (lp.mm ? 1 : 0) || 24; }));
  const startHour = Math.max(0, earliest), endHour = Math.min(24, Math.max(latest, startHour + 6));
  const hours = Array.from({ length: endHour - startHour }, (_, i) => startHour + i);
  const dndId = useId();
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 8 } }), useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 6 } }));
  const [nowTop, setNowTop] = useState<number | null>(null);
  useEffect(() => {
    const calc = () => { const lp = localParts(new Date(), p.tz); setNowTop(((lp.hh - startHour) * 60 + lp.mm) / 60 * HOUR_PX); };
    calc();
    const id = setInterval(calc, 60000);
    return () => clearInterval(id);
  }, [p.tz, startHour]);

  const onDragEnd = (e: DragEndEvent) => {
    const o = e.active.data.current?.o as DisplayOccurrence | undefined;
    const fromDay = e.active.data.current?.day as string | undefined;
    if (!o || !fromDay) return;
    const toDay = (e.over?.id as string | undefined) ?? fromDay;
    const dayShift = Math.round((Date.parse(`${toDay}T00:00:00Z`) - Date.parse(`${fromDay}T00:00:00Z`)) / 86400000);
    const minuteShift = Math.round((e.delta.y / HOUR_PX) * 60 / 15) * 15;
    p.onMove(o, dayShift, minuteShift);
  };

  return (
    <div className="overflow-hidden rounded-[var(--radius-card)] border border-line bg-card shadow-card">
      <div className="grid border-b border-line" style={{ gridTemplateColumns: `4rem repeat(${p.days}, minmax(0,1fr))` }}>
        <div />
        {dayKeys.map((k) => (
          <div key={k} className={cn("border-l border-line px-2 py-2 text-center", k === p.today && "bg-accent-soft")}>
            <p className="text-xs font-semibold uppercase tracking-wide text-muted">{fmtDay(`${k}T12:00:00Z`, "UTC", { weekday: "short" })}</p>
            <p className={cn("font-display text-2xl", k === p.today && "text-accent")}>{Number(k.slice(8))}</p>
            <div className="mt-1 space-y-1">
              {allDay.filter((o) => o.startDate! <= k && o.endDate! > k).map((o) => (
                <button key={o.key} onClick={() => p.onOpen(o)} className="block w-full truncate rounded-lg px-2 py-1 text-left text-xs font-semibold text-white" style={{ backgroundColor: o.color }}>{o.title}</button>
              ))}
            </div>
            {p.canCreate && <button className="sr-only focus:not-sr-only" onClick={() => p.onCreate(k, null)}>Add all-day event</button>}
          </div>
        ))}
      </div>
      <DndContext id={dndId} sensors={sensors} onDragEnd={onDragEnd}>
        <div className="relative max-h-[calc(100dvh-20rem)] min-h-[28rem] overflow-y-auto">
          <div className="grid" style={{ gridTemplateColumns: `4rem repeat(${p.days}, minmax(0,1fr))` }}>
            <div>
              {hours.map((h) => (
                <div key={h} className="relative pr-2 text-right text-xs text-muted" style={{ height: HOUR_PX }}>
                  <span className="relative -top-2">{h === startHour ? "" : fmtTime(zonedToInstant({ y: 2026, m: 1, d: 1, hh: h, mm: 0, ss: 0 }, "UTC"), "UTC", p.h24)}</span>
                </div>
              ))}
            </div>
            {dayKeys.map((k) => (
              <DayColumn key={k} dayKey={k} {...p} hours={hours} startHour={startHour} positioned={layoutDay(timed.filter((o) => localDateKey(o.start, p.tz) <= k && localDateKey(new Date(new Date(o.end).getTime() - 1), p.tz) >= k), k, p.tz, startHour)} nowTop={k === p.today ? nowTop : null} />
            ))}
          </div>
        </div>
      </DndContext>
    </div>
  );
}

function DayColumn({ dayKey, hours, startHour, positioned, nowTop, onOpen, onCreate, canCreate, tz, h24, members }: CalendarViewProps & { dayKey: string; hours: number[]; startHour: number; positioned: Positioned[]; nowTop: number | null; onOpen: (o: DisplayOccurrence) => void; onCreate: (day: string, minutes: number | null) => void }) {
  const { setNodeRef, isOver } = useDroppable({ id: dayKey });
  return (
    <div ref={setNodeRef} className={cn("relative border-l border-line", isOver && "bg-accent-soft/50")}
      onClick={(e) => {
        if (!canCreate || e.target !== e.currentTarget) return;
        const y = e.clientY - e.currentTarget.getBoundingClientRect().top;
        onCreate(dayKey, startHour * 60 + Math.floor((y / HOUR_PX) * 2) * 30);
      }}>
      {hours.map((h) => <div key={h} className="pointer-events-none border-b border-line/60" style={{ height: HOUR_PX }} />)}
      {nowTop !== null && nowTop >= 0 && <div className="pointer-events-none absolute inset-x-0 z-10 h-0.5 bg-warm" style={{ top: nowTop }}><span className="absolute -left-1.5 -top-1 h-2.5 w-2.5 rounded-full bg-warm" /></div>}
      {positioned.map((pp) => <EventBlock key={pp.o.key} pp={pp} dayKey={dayKey} tz={tz} h24={h24} members={members} onOpen={onOpen} />)}
    </div>
  );
}

function EventBlock({ pp, dayKey, tz, h24, members, onOpen }: { pp: Positioned; dayKey: string; tz: string; h24: boolean; members: MemberLite[]; onOpen: (o: DisplayOccurrence) => void }) {
  const { o } = pp;
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id: `${o.key}@${dayKey}`, data: { o, day: dayKey }, disabled: o.readOnly });
  const people = o.memberIds.map((id) => members.find((m) => m.id === id)).filter(Boolean) as MemberLite[];
  return (
    <button
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      type="button"
      onClick={() => onOpen(o)}
      className={cn("absolute z-[5] overflow-hidden rounded-xl px-2 py-1 text-left text-xs shadow-sm ring-1 ring-black/5 transition-shadow", isDragging ? "z-20 shadow-xl" : "hover:shadow-md", !o.readOnly && "touch-none")}
      style={{
        top: pp.top, height: pp.height, left: `calc(${(pp.col / pp.cols) * 100}% + 2px)`, width: `calc(${100 / pp.cols}% - 4px)`,
        backgroundColor: `color-mix(in srgb, ${o.color} 18%, var(--card))`, borderLeft: `4px solid ${o.color}`,
        transform: transform ? `translate3d(${transform.x}px, ${transform.y}px, 0)` : undefined,
      }}
    >
      <p className="flex items-center gap-1 truncate font-semibold text-ink">
        {o.visibility === "private" && <Lock className="h-3 w-3 shrink-0" />}{o.recurring && <Repeat className="h-3 w-3 shrink-0 opacity-60" />}{o.title}
      </p>
      {pp.height > 36 && <p className="truncate text-muted">{fmtTime(o.start, tz, h24)} – {fmtTime(o.end, tz, h24)}{o.location ? ` · ${o.location}` : ""}</p>}
      {pp.height > 60 && people.length > 0 && <div className="mt-1 flex -space-x-1.5">{people.slice(0, 4).map((m) => <MemberAvatar key={m.id} name={m.display_name} color={m.color} emoji={m.avatar_emoji} size="sm" className="h-6 w-6 text-[0.6rem]" />)}</div>}
    </button>
  );
}

// ---------------------------------------------------------------------------
// Month
// ---------------------------------------------------------------------------
function MonthGrid(p: CalendarViewProps & { onOpen: (o: DisplayOccurrence) => void; onDay: (d: string) => void; onCreate: (d: string) => void }) {
  const anchor = parseYMD(p.date);
  const cells: YMD[] = Array.from({ length: 42 }, (_, i) => addDays(parseYMD(p.rangeStart), i));
  const names = Array.from({ length: 7 }, (_, i) => fmtDay(`${ymdToString(cells[i]!)}T12:00:00Z`, "UTC", { weekday: "short" }));
  return (
    <div className="overflow-hidden rounded-[var(--radius-card)] border border-line bg-card shadow-card">
      <div className="grid grid-cols-7 border-b border-line">{names.map((n) => <p key={n} className="py-2 text-center text-xs font-semibold uppercase tracking-wide text-muted">{n}</p>)}</div>
      <div className="grid grid-cols-7">
        {cells.map((c) => {
          const k = ymdToString(c);
          const items = p.occurrences.filter((o) => (o.allDay ? o.startDate! <= k && o.endDate! > k : localDateKey(o.start, p.tz) === k));
          return (
            <div key={k} className={cn("min-h-28 border-b border-l border-line p-1.5 first:border-l-0 [&:nth-child(7n+1)]:border-l-0", c.m !== anchor.m && "bg-ink/[0.025]")}>
              <div className="flex items-center justify-between">
                <button onClick={() => p.onDay(k)} className={cn("inline-flex h-8 min-w-8 items-center justify-center rounded-full px-1.5 text-sm font-semibold", k === p.today ? "bg-accent text-accent-ink" : c.m !== anchor.m ? "text-muted/60" : "hover:bg-ink/5")} aria-label={`Open ${fmtDay(`${k}T12:00:00Z`, "UTC")}`}>{c.d}</button>
                {p.canCreate && <button onClick={() => p.onCreate(k)} className="inline-flex h-8 w-8 items-center justify-center rounded-full text-muted opacity-60 hover:bg-ink/5 hover:opacity-100" aria-label={`Add event on ${k}`}><Plus className="h-4 w-4" /></button>}
              </div>
              <ul className="mt-1 space-y-0.5">
                {items.slice(0, 3).map((o) => (
                  <li key={o.key}>
                    <button onClick={() => p.onOpen(o)} className="flex w-full items-center gap-1 truncate rounded-md px-1.5 py-0.5 text-left text-xs hover:bg-ink/5" style={o.allDay ? { backgroundColor: o.color, color: "white" } : undefined}>
                      {!o.allDay && <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: o.color }} />}
                      {!o.allDay && <span className="text-muted">{fmtTime(o.start, p.tz, p.h24)}</span>}
                      <span className="truncate font-medium">{o.title}</span>
                    </button>
                  </li>
                ))}
                {items.length > 3 && <li><button onClick={() => p.onDay(k)} className="px-1.5 text-xs font-semibold text-accent">+{items.length - 3} more</button></li>}
              </ul>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Agenda / search results
// ---------------------------------------------------------------------------
function Agenda(p: CalendarViewProps & { onOpen: (o: DisplayOccurrence) => void }) {
  const q = p.query.trim().toLowerCase();
  const items = q ? p.occurrences.filter((o) => `${o.title} ${o.location ?? ""} ${o.description ?? ""}`.toLowerCase().includes(q)) : p.occurrences;
  const groups = new Map<string, DisplayOccurrence[]>();
  for (const o of items) {
    const k = o.allDay ? o.startDate! : localDateKey(o.start, p.tz);
    groups.set(k, [...(groups.get(k) ?? []), o]);
  }
  if (items.length === 0) return <p className="rounded-[var(--radius-card)] bg-card py-16 text-center text-muted shadow-card">{q ? "No matching events." : "Nothing scheduled in this period."}</p>;
  return (
    <div className="space-y-4">
      {[...groups.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([k, list]) => (
        <section key={k} className="rounded-[var(--radius-card)] bg-card p-4 shadow-card">
          <h2 className={cn("mb-2 font-sans text-sm font-semibold uppercase tracking-wide", k === p.today ? "text-accent" : "text-muted")}>{k === p.today ? "Today · " : ""}{fmtDay(`${k}T12:00:00Z`, "UTC")}</h2>
          <ul className="divide-y divide-line">
            {list.map((o) => (
              <li key={o.key}>
                <button onClick={() => p.onOpen(o)} className="flex w-full items-center gap-4 py-3 text-left">
                  <span className="w-24 shrink-0 text-sm text-muted tabular">{o.allDay ? "All day" : fmtTime(o.start, p.tz, p.h24)}</span>
                  <span className="h-8 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: o.color }} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{o.title}</span>
                    <span className="block truncate text-sm text-muted">{o.calendarName}{o.location ? ` · ${o.location}` : ""}</span>
                  </span>
                  {o.recurring && <Badge><Repeat className="h-3 w-3" />Repeats</Badge>}
                  <span className="flex -space-x-2">{o.memberIds.map((id) => p.members.find((m) => m.id === id)).filter(Boolean).slice(0, 4).map((m) => <MemberAvatar key={m!.id} name={m!.display_name} color={m!.color} emoji={m!.avatar_emoji} size="sm" ring />)}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Find a time
// ---------------------------------------------------------------------------
function FindTime({ open, onOpenChange, members, tz, h24, onPick }: { open: boolean; onOpenChange: (o: boolean) => void; members: MemberLite[]; tz: string; h24: boolean; onPick: (s: string, e: string) => void }) {
  const people = members.filter((m) => m.kind === "person");
  const [selected, setSelected] = useState<string[]>(people.map((m) => m.id));
  const [duration, setDuration] = useState(60);
  const [days, setDays] = useState(7);
  const [slots, setSlots] = useState<{ start: string; end: string }[] | null>(null);
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();
  const search = () => start(async () => {
    const r = await findTimeAction({ memberIds: selected, durationMinutes: duration, days, dayStartHour: 8, dayEndHour: 21 });
    setError(r.error);
    setSlots(r.slots ?? null);
  });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title="Find a time" description="Searches everyone's calendars, including private events (shown only as busy).">
        <div className="space-y-5">
          <div className="flex flex-wrap gap-2">
            {people.map((m) => {
              const on = selected.includes(m.id);
              return <button key={m.id} type="button" aria-pressed={on} onClick={() => setSelected((c) => (on ? c.filter((x) => x !== m.id) : [...c, m.id]))} className={cn("flex h-11 items-center gap-2 rounded-full border-2 pl-1 pr-3 text-sm font-semibold", on ? "border-transparent text-white" : "border-line")} style={on ? { backgroundColor: m.color } : undefined}><MemberAvatar name={m.display_name} color={m.color} emoji={m.avatar_emoji} size="sm" />{m.display_name}</button>;
            })}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <label className="text-sm font-semibold">Length<Select value={duration} onChange={(e) => setDuration(Number(e.target.value))} className="mt-1">{[30, 60, 90, 120, 180].map((m) => <option key={m} value={m}>{m < 60 ? `${m} min` : `${m / 60} hour${m > 60 ? "s" : ""}`}</option>)}</Select></label>
            <label className="text-sm font-semibold">Within<Select value={days} onChange={(e) => setDays(Number(e.target.value))} className="mt-1">{[3, 7, 14, 30].map((d) => <option key={d} value={d}>{d} days</option>)}</Select></label>
          </div>
          <Button onClick={search} disabled={pending || selected.length === 0} className="w-full"><Clock className="h-4 w-4" />{pending ? "Searching…" : "Find times"}</Button>
          {error && <Alert tone="danger">{error}</Alert>}
          {slots && (slots.length === 0 ? <p className="text-center text-muted">No shared free time between 8am and 9pm in that period.</p> : (
            <ul className="space-y-2">
              {slots.map((s) => (
                <li key={s.start}><button onClick={() => onPick(s.start, s.end)} className="flex w-full items-center justify-between rounded-2xl border border-line px-4 py-3 text-left hover:border-accent hover:bg-accent-soft">
                  <span className="font-semibold">{fmtDay(s.start, tz, { weekday: "long", month: "short", day: "numeric" })}</span>
                  <span className="text-muted">{fmtTime(s.start, tz, h24)} – {fmtTime(s.end, tz, h24)}</span>
                </button></li>
              ))}
            </ul>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
