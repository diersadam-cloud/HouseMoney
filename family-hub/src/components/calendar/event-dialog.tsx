"use client";
import { useMemo, useState, useTransition } from "react";
import { AlertTriangle, Lock, MapPin, Repeat, Trash2 } from "lucide-react";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea, Checkbox } from "@/components/ui/field";
import { Alert, Badge } from "@/components/ui/badge";
import { MemberAvatar } from "@/components/ui/avatar";
import { conflictsFor, type BusyItem } from "@/lib/calendar/conflicts";
import { describeRRule, formatRRule, localParts, parseRRule, zonedToInstant, type RRule, type Weekday } from "@/lib/calendar/recurrence";
import type { DisplayOccurrence } from "@/lib/calendar/occurrences";
import type { CalendarRow } from "@/lib/calendar/occurrences";
import { deleteEventAction, saveEventAction } from "@/modules/calendar/actions";
import { fmtDay, fmtTime } from "@/lib/format";
import { cn } from "@/lib/utils";

export interface MemberLite { id: string; display_name: string; color: string; avatar_emoji: string | null; kind: string }

const pad = (n: number) => String(n).padStart(2, "0");
export const toLocalInput = (iso: string | Date, tz: string) => {
  const p = localParts(new Date(iso), tz);
  return `${p.y}-${pad(p.m)}-${pad(p.d)}T${pad(p.hh)}:${pad(p.mm)}`;
};
const localInputToDate = (s: string, tz: string) => {
  const [d, t] = s.split("T");
  const [y, m, dd] = d!.split("-").map(Number);
  const [hh, mm] = t!.split(":").map(Number);
  return zonedToInstant({ y: y!, m: m!, d: dd!, hh: hh!, mm: mm!, ss: 0 }, tz);
};
const addMinutesLocal = (s: string, mins: number, tz: string) => toLocalInput(new Date(localInputToDate(s, tz).getTime() + mins * 60000), tz);
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const CATEGORIES = ["", "appointment", "school", "sports", "work", "social", "travel", "vacation", "holiday", "countdown", "maintenance", "other"];
const REMINDER_OPTIONS = [0, 5, 10, 15, 30, 60, 120, 1440, 2880, 10080];
const reminderLabel = (m: number) => (m === 0 ? "At start" : m < 60 ? `${m} min before` : m < 1440 ? `${m / 60} hour${m > 60 ? "s" : ""} before` : `${m / 1440} day${m > 1440 ? "s" : ""} before`);

type RepeatKind = "none" | "daily" | "weekly" | "monthly" | "monthly_nth" | "yearly" | "custom";
type EndKind = "never" | "until" | "count";

function ruleFromState(kind: RepeatKind, startLocal: string, days: Weekday[], interval: number, end: EndKind, until: string, count: number, custom: string): string | null {
  if (kind === "none") return null;
  if (kind === "custom") return custom.trim() || null;
  const [y, m, d] = startLocal.slice(0, 10).split("-").map(Number);
  const wd = new Date(Date.UTC(y!, m! - 1, d!)).getUTCDay() as Weekday;
  const r: RRule = { freq: kind === "daily" ? "DAILY" : kind === "weekly" ? "WEEKLY" : kind === "yearly" ? "YEARLY" : "MONTHLY", interval: Math.max(1, interval) };
  if (kind === "weekly") r.byDay = (days.length ? days : [wd]).map((weekday) => ({ weekday }));
  if (kind === "monthly_nth") {
    const nth = Math.ceil(d! / 7);
    const daysInMonth = new Date(Date.UTC(y!, m!, 0)).getUTCDate();
    r.byDay = [{ weekday: wd, ordinal: d! + 7 > daysInMonth ? -1 : nth }];
  }
  if (end === "until" && until) {
    const [uy, um, ud] = until.split("-").map(Number);
    r.until = new Date(Date.UTC(uy!, um! - 1, ud!, 23, 59, 59));
  }
  if (end === "count") r.count = Math.max(1, count);
  return formatRRule(r);
}

function stateFromRule(rrule: string | null): { kind: RepeatKind; days: Weekday[]; interval: number; end: EndKind; until: string; count: number } {
  const base = { kind: "none" as RepeatKind, days: [] as Weekday[], interval: 1, end: "never" as EndKind, until: "", count: 10 };
  if (!rrule) return base;
  try {
    const r = parseRRule(rrule);
    const simple = !r.byMonthDay && !r.byMonth && (r.freq !== "MONTHLY" || !r.byDay || (r.byDay.length === 1 && r.byDay[0]!.ordinal));
    if (!simple || (r.freq !== "WEEKLY" && r.byDay && r.freq !== "MONTHLY")) return { ...base, kind: "custom" };
    const kind: RepeatKind = r.freq === "DAILY" ? "daily" : r.freq === "WEEKLY" ? "weekly" : r.freq === "YEARLY" ? "yearly" : r.byDay ? "monthly_nth" : "monthly";
    return {
      kind,
      days: r.freq === "WEEKLY" ? (r.byDay ?? []).map((b) => b.weekday) : [],
      interval: r.interval,
      end: r.until ? "until" : r.count ? "count" : "never",
      until: r.until ? r.until.toISOString().slice(0, 10) : "",
      count: r.count ?? 10,
    };
  } catch {
    return { ...base, kind: "custom" };
  }
}

export interface EventDialogProps {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  tz: string;
  calendars: CalendarRow[];
  members: MemberLite[];
  occurrence?: DisplayOccurrence | null; // edit
  defaults?: { start: string; end: string; allDay?: boolean; calendarId?: string; memberIds?: string[] }; // create (local inputs)
  busy: BusyItem[];
  defaultReminder: number | null;
  canDelete: boolean;
  onSaved?: () => void;
}

export function EventDialog(p: EventDialogProps) {
  return (
    <Dialog open={p.open} onOpenChange={p.onOpenChange}>
      {p.open && <DialogContent title={p.occurrence ? "Edit event" : "New event"} wide><EventForm {...p} /></DialogContent>}
    </Dialog>
  );
}

function EventForm({ tz, calendars, members, occurrence: o, defaults, busy, defaultReminder, canDelete, onOpenChange, onSaved }: EventDialogProps) {
  const writable = calendars.filter((c) => !c.read_only);
  const readOnly = Boolean(o?.readOnly);
  const [title, setTitle] = useState(o?.title ?? "");
  const [calendarId, setCalendarId] = useState(o?.calendarId ?? defaults?.calendarId ?? writable[0]?.id ?? "");
  const [allDay, setAllDay] = useState(o?.allDay ?? defaults?.allDay ?? false);
  const [start, setStart] = useState(o ? toLocalInput(o.start, tz) : defaults?.start ?? toLocalInput(new Date(), tz));
  const [end, setEnd] = useState(o ? toLocalInput(o.end, tz) : defaults?.end ?? addMinutesLocal(defaults?.start ?? toLocalInput(new Date(), tz), 60, tz));
  const [startDate, setStartDate] = useState(o?.startDate ?? (o ? toLocalInput(o.start, tz).slice(0, 10) : (defaults?.start ?? "").slice(0, 10)));
  const [endDate, setEndDate] = useState(() => {
    if (o?.endDate) {
      const [y, m, d] = o.endDate.split("-").map(Number);
      return new Date(Date.UTC(y!, m! - 1, d! - 1)).toISOString().slice(0, 10); // stored exclusive → inclusive
    }
    return (defaults?.start ?? toLocalInput(new Date(), tz)).slice(0, 10);
  });
  const initialRule = stateFromRule(o?.rrule ?? null);
  const [repeat, setRepeat] = useState<RepeatKind>(initialRule.kind);
  const [days, setDays] = useState<Weekday[]>(initialRule.days);
  const [interval, setInterval_] = useState(initialRule.interval);
  const [endKind, setEndKind] = useState<EndKind>(initialRule.end);
  const [until, setUntil] = useState(initialRule.until);
  const [count, setCount] = useState(initialRule.count);
  const [custom, setCustom] = useState(o?.rrule ?? "");
  const [memberIds, setMemberIds] = useState<string[]>(o?.memberIds ?? defaults?.memberIds ?? []);
  const [location, setLocation] = useState(o?.location ?? "");
  const [description, setDescription] = useState(o?.description ?? "");
  const [category, setCategory] = useState(o?.category ?? "");
  const [isPrivate, setPrivate] = useState(o?.visibility === "private");
  const [travelBefore, setTravelBefore] = useState(o?.travelBefore ?? 0);
  const [reminders, setReminders] = useState<number[]>(o ? o.reminders : defaultReminder !== null ? [defaultReminder] : []);
  const [scope, setScope] = useState<"all" | "this" | "following">(o?.recurring ? "this" : "all");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string>();
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [pending, start_] = useTransition();
  const synced = o ? calendars.find((c) => c.id === o.calendarId)?.source !== "local" : false;

  const rrule = ruleFromState(repeat, allDay ? `${startDate}T00:00` : start, days, interval, endKind, until, count, custom);
  const conflicts = useMemo(() => {
    if (allDay || !start || !end || memberIds.length === 0) return [];
    try {
      const s = localInputToDate(start, tz), e = localInputToDate(end, tz);
      if (!(s < e)) return [];
      return conflictsFor({ id: o?.key ?? "new", start: s, end: e, memberIds, travelBefore }, busy);
    } catch {
      return [];
    }
  }, [allDay, start, end, memberIds, busy, o?.key, tz, travelBefore]);

  const submit = () =>
    start_(async () => {
      setError(undefined);
      setFieldErrors({});
      const input = {
        calendarId, title, allDay, timezone: o?.timezone ?? tz, rrule: o?.recurring && scope === "this" ? o.rrule : rrule,
        start: allDay ? undefined : start, end: allDay ? undefined : end, startDate: allDay ? startDate : undefined, endDate: allDay ? endDate : undefined,
        memberIds, location, description, category, visibility: isPrivate ? "private" : "default", travelBefore, travelAfter: 0, reminders,
      };
      const r = await saveEventAction({ eventId: o?.eventId, version: o?.version, scope: o?.recurring ? scope : "all", originalStart: o?.originalStart, input });
      if (r.fieldErrors) setFieldErrors(r.fieldErrors);
      else if (r.error) setError(r.error);
      else { onSaved?.(); onOpenChange(false); }
    });
  const remove = () =>
    start_(async () => {
      const r = await deleteEventAction({ eventId: o!.eventId, version: o!.version, scope: o!.recurring ? scope : "all", originalStart: o!.originalStart });
      if (r.error) setError(r.error);
      else { onSaved?.(); onOpenChange(false); }
    });

  if (readOnly) {
    return (
      <div className="space-y-4">
        <Alert tone="info"><Lock className="mr-1 inline h-4 w-4" />This event comes from a read-only calendar ({o!.calendarName}). Change it in the original calendar.</Alert>
        <p className="font-display text-2xl">{o!.title}</p>
        <p className="text-muted">{o!.allDay ? fmtDay(o!.start, tz) : `${fmtDay(o!.start, tz)} · ${fmtTime(o!.start, tz)} – ${fmtTime(o!.end, tz)}`}</p>
        {o!.location && <p className="flex items-center gap-2"><MapPin className="h-4 w-4" />{o!.location}</p>}
        {o!.description && <p className="whitespace-pre-wrap text-sm">{o!.description}</p>}
      </div>
    );
  }

  return (
    <form onSubmit={(e) => { e.preventDefault(); submit(); }} className="space-y-5" noValidate>
      {error && <Alert tone="danger">{error}</Alert>}
      <Field id="ev-title" label="What" error={fieldErrors.title}>
        {(a) => <Input {...a} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Dentist appointment" autoFocus maxLength={200} className="h-14 text-lg" />}
      </Field>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="ev-cal" label="Calendar">
          {(a) => (
            <Select {...a} value={calendarId} onChange={(e) => setCalendarId(e.target.value)} disabled={Boolean(o && synced)}>
              {writable.map((c) => <option key={c.id} value={c.id}>{c.name}{c.visibility === "private" ? " (private)" : c.visibility === "adults" ? " (adults)" : ""}</option>)}
            </Select>
          )}
        </Field>
        <div className="flex items-end"><Checkbox label="All day" checked={allDay} onChange={(e) => setAllDay(e.target.checked)} /></div>
      </div>

      {allDay ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="ev-sd" label="Starts" error={fieldErrors.startDate}>{(a) => <Input {...a} type="date" value={startDate} onChange={(e) => { setStartDate(e.target.value); if (endDate < e.target.value) setEndDate(e.target.value); }} />}</Field>
          <Field id="ev-ed" label="Ends" error={fieldErrors.endDate}>{(a) => <Input {...a} type="date" value={endDate} min={startDate} onChange={(e) => setEndDate(e.target.value)} />}</Field>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="ev-s" label="Starts" error={fieldErrors.start}>
            {(a) => <Input {...a} type="datetime-local" value={start} onChange={(e) => { const dur = localInputToDate(end, tz).getTime() - localInputToDate(start, tz).getTime(); setStart(e.target.value); if (e.target.value) setEnd(addMinutesLocal(e.target.value, Math.max(15, dur / 60000), tz)); }} />}
          </Field>
          <Field id="ev-e" label="Ends" error={fieldErrors.end}>{(a) => <Input {...a} type="datetime-local" value={end} min={start} onChange={(e) => setEnd(e.target.value)} />}</Field>
        </div>
      )}

      {!(o?.recurring && scope === "this") && (
        <fieldset className="space-y-3 rounded-2xl border border-line p-4">
          <legend className="flex items-center gap-2 px-1 text-sm font-semibold"><Repeat className="h-4 w-4" />Repeat</legend>
          <div className="grid gap-3 sm:grid-cols-2">
            <Select value={repeat} onChange={(e) => setRepeat(e.target.value as RepeatKind)} aria-label="Repeat" disabled={synced && Boolean(o?.recurring)}>
              <option value="none">Does not repeat</option>
              <option value="daily">Daily</option>
              <option value="weekly">Weekly</option>
              <option value="monthly">Monthly on the same date</option>
              <option value="monthly_nth">Monthly on the same weekday</option>
              <option value="yearly">Yearly</option>
              <option value="custom">Custom rule (RRULE)</option>
            </Select>
            {repeat !== "none" && repeat !== "custom" && (
              <label className="flex items-center gap-2 text-sm">Every <Input type="number" min={1} max={99} value={interval} onChange={(e) => setInterval_(Number(e.target.value) || 1)} className="w-20" aria-label="Interval" /> {repeat === "daily" ? "day(s)" : repeat === "weekly" ? "week(s)" : repeat === "yearly" ? "year(s)" : "month(s)"}</label>
            )}
          </div>
          {repeat === "weekly" && (
            <div className="flex flex-wrap gap-2" role="group" aria-label="Days of the week">
              {DAYS.map((d, i) => (
                <button key={d} type="button" aria-pressed={days.includes(i as Weekday)} onClick={() => setDays((cur) => (cur.includes(i as Weekday) ? cur.filter((x) => x !== i) : [...cur, i as Weekday].sort()))}
                  className={cn("h-11 w-14 rounded-full border text-sm font-semibold", days.includes(i as Weekday) ? "border-accent bg-accent text-accent-ink" : "border-line")}>{d}</button>
              ))}
            </div>
          )}
          {repeat === "custom" && <Field id="ev-rrule" label="Rule" error={fieldErrors.rrule} hint="e.g. FREQ=MONTHLY;BYDAY=2TU">{(a) => <Input {...a} value={custom} onChange={(e) => setCustom(e.target.value.toUpperCase())} />}</Field>}
          {repeat !== "none" && repeat !== "custom" && (
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <Select value={endKind} onChange={(e) => setEndKind(e.target.value as EndKind)} className="w-auto" aria-label="Ends">
                <option value="never">Never ends</option>
                <option value="until">Ends on date</option>
                <option value="count">Ends after</option>
              </Select>
              {endKind === "until" && <Input type="date" value={until} onChange={(e) => setUntil(e.target.value)} className="w-auto" aria-label="End date" />}
              {endKind === "count" && <label className="flex items-center gap-2"><Input type="number" min={1} max={500} value={count} onChange={(e) => setCount(Number(e.target.value) || 1)} className="w-24" aria-label="Occurrences" />times</label>}
            </div>
          )}
          {rrule && fieldErrors.rrule === undefined && <p className="text-sm text-muted">{describeRRule(rrule)}</p>}
        </fieldset>
      )}

      <fieldset>
        <legend className="mb-2 text-sm font-semibold">Who</legend>
        <div className="flex flex-wrap gap-2">
          {members.map((m) => {
            const on = memberIds.includes(m.id);
            return (
              <button key={m.id} type="button" aria-pressed={on} onClick={() => setMemberIds((cur) => (on ? cur.filter((x) => x !== m.id) : [...cur, m.id]))}
                className={cn("flex h-12 items-center gap-2 rounded-full border-2 pl-1 pr-4 font-medium", on ? "border-transparent text-white" : "border-line")} style={on ? { backgroundColor: m.color } : undefined}>
                <MemberAvatar name={m.display_name} color={m.color} emoji={m.avatar_emoji} size="sm" />{m.display_name}
              </button>
            );
          })}
        </div>
      </fieldset>

      {conflicts.length > 0 && (
        <Alert tone="warning" title="Scheduling conflict">
          <ul className="mt-1 space-y-0.5">
            {conflicts.slice(0, 4).map((c, i) => {
              const other = c.a.id === (o?.key ?? "new") ? c.b : c.a;
              const names = c.memberIds.map((id) => members.find((m) => m.id === id)?.display_name).filter(Boolean).join(", ");
              return <li key={i}>{names}: {other.title ?? "Busy"} ({fmtTime(other.start, tz)} – {fmtTime(other.end, tz)})</li>;
            })}
          </ul>
          You can still save it.
        </Alert>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="ev-loc" label="Where" optional>{(a) => <Input {...a} value={location} onChange={(e) => setLocation(e.target.value)} maxLength={500} />}</Field>
        <Field id="ev-cat" label="Category" optional hint="Countdown, vacation and holiday events appear in the Countdowns widget">
          {(a) => <Select {...a} value={category} onChange={(e) => setCategory(e.target.value)}>{CATEGORIES.map((c) => <option key={c} value={c}>{c ? c[0]!.toUpperCase() + c.slice(1) : "None"}</option>)}</Select>}
        </Field>
        {!allDay && (
          <Field id="ev-travel" label="Travel time before" optional>
            {(a) => <Select {...a} value={travelBefore} onChange={(e) => setTravelBefore(Number(e.target.value))}>{[0, 10, 15, 20, 30, 45, 60, 90].map((m) => <option key={m} value={m}>{m ? `${m} minutes` : "None"}</option>)}</Select>}
          </Field>
        )}
        {!o?.recurring || scope !== "this" ? (
          <Field id="ev-rem" label="Reminder" optional>
            {(a) => (
              <Select {...a} value={reminders[0] ?? ""} onChange={(e) => setReminders(e.target.value === "" ? [] : [Number(e.target.value)])}>
                <option value="">No reminder</option>
                {REMINDER_OPTIONS.map((m) => <option key={m} value={m}>{reminderLabel(m)}</option>)}
              </Select>
            )}
          </Field>
        ) : null}
      </div>
      <Field id="ev-notes" label="Notes" optional>{(a) => <Textarea {...a} rows={3} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={8000} />}</Field>
      <Checkbox label={<span className="flex items-center gap-2"><Lock className="h-4 w-4" />Private — others see only that you&apos;re busy</span>} checked={isPrivate} onChange={(e) => setPrivate(e.target.checked)} />
      {synced && <p className="text-sm text-muted"><Badge tone="info">Synced</Badge> Changes are sent to {calendars.find((c) => c.id === calendarId)?.name} automatically.</p>}

      {o?.recurring && (
        <fieldset className="rounded-2xl bg-accent-soft p-4">
          <legend className="sr-only">Apply changes to</legend>
          <p className="mb-2 text-sm font-semibold">This is a repeating event. Apply to:</p>
          <div className="flex flex-wrap gap-2">
            {(synced ? (["all"] as const) : (["this", "following", "all"] as const)).map((s) => (
              <button key={s} type="button" aria-pressed={scope === s} onClick={() => setScope(s)} className={cn("h-11 rounded-full border px-4 text-sm font-semibold", scope === s ? "border-accent bg-accent text-accent-ink" : "border-line bg-card")}>
                {s === "this" ? "Only this one" : s === "following" ? "This and following" : "All events"}
              </button>
            ))}
          </div>
        </fieldset>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
        {o && canDelete ? (
          confirmDelete ? (
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold text-danger"><AlertTriangle className="mr-1 inline h-4 w-4" />{synced ? `Also deletes it from ${o.calendarName}.` : "Delete?"}</span>
              <Button variant="danger" size="sm" onClick={remove} disabled={pending}>Yes, delete{o.recurring ? (scope === "this" ? " this one" : scope === "following" ? " following" : " all") : ""}</Button>
              <Button variant="ghost" size="sm" onClick={() => setConfirmDelete(false)}>Keep</Button>
            </div>
          ) : (
            <Button variant="ghost" onClick={() => setConfirmDelete(true)} className="text-danger"><Trash2 className="h-4 w-4" />Delete</Button>
          )
        ) : <span />}
        <div className="flex gap-2">
          <Button variant="secondary" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button type="submit" disabled={pending || !title.trim() || !calendarId}>{pending ? "Saving…" : "Save"}</Button>
        </div>
      </div>
    </form>
  );
}
