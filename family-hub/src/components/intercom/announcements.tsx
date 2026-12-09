"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus, Send, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Alert, Badge } from "@/components/ui/badge";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Checkbox, Field, Input, Select, Textarea } from "@/components/ui/field";
import { cancelSpoken, deleteRule, saveRule, sendSpoken, setRuleActive } from "@/modules/intercom/actions";
import { WEEKDAY_LABELS } from "@/lib/chores/schedule";
import { cn } from "@/lib/utils";

export interface Tablet { id: string; name: string; room: string | null; online: boolean }
export interface Sent {
  id: string; text: string; priority: string; status: string; source: string; scheduled_for: string; target_all: boolean; target_rooms: string[]; target_device_ids: string[];
  deliveries: { device_id: string; status: string; detail: string | null }[];
  cancellable: boolean;
}
export interface RuleRow { id: string; kind: string; label: string; time: string | null; minutes_before: number | null; weekdays: number[]; text: string | null; target_all: boolean; target_rooms: string[]; target_device_ids: string[]; priority: string; active: boolean }

const STATUS: Record<string, { label: string; tone: "ok" | "warning" | "danger" | "neutral" | "info" }> = {
  queued: { label: "Waiting", tone: "neutral" }, delivered: { label: "Received", tone: "info" }, playing: { label: "Playing", tone: "info" }, played: { label: "Played", tone: "ok" },
  skipped_quiet: { label: "Quiet hours", tone: "warning" }, failed: { label: "Failed", tone: "danger" }, expired: { label: "Too late", tone: "warning" },
};
const KINDS: Record<string, string> = { bedtime: "Bedtime", meal: "Meal (what's planned)", chore: "Chores still to do", maintenance: "House jobs due", event: "Event starting soon", custom: "Custom message" };

function Targets({ tablets, all, setAll, ids, setIds, rooms, setRooms }: { tablets: Tablet[]; all: boolean; setAll: (b: boolean) => void; ids: string[]; setIds: (x: string[]) => void; rooms: string[]; setRooms: (x: string[]) => void }) {
  const roomNames = [...new Set(tablets.map((t) => t.room).filter(Boolean))] as string[];
  const chip = (on: boolean) => cn("inline-flex h-11 items-center rounded-full border px-4 font-semibold", on ? "border-accent bg-accent-soft" : "border-line bg-card text-muted");
  const toggle = (xs: string[], set: (v: string[]) => void, v: string) => set(xs.includes(v) ? xs.filter((x) => x !== v) : [...xs, v]);
  return (
    <fieldset><legend className="mb-2 text-sm font-semibold">Play on</legend>
      <div className="flex flex-wrap gap-2">
        <button type="button" aria-pressed={all} className={chip(all)} onClick={() => setAll(true)}>All tablets</button>
        {roomNames.map((r) => <button key={`r-${r}`} type="button" aria-pressed={!all && rooms.includes(r)} className={chip(!all && rooms.includes(r))} onClick={() => { setAll(false); toggle(rooms, setRooms, r); }}>Room: {r}</button>)}
        {tablets.map((t) => <button key={t.id} type="button" aria-pressed={!all && ids.includes(t.id)} className={chip(!all && ids.includes(t.id))} onClick={() => { setAll(false); toggle(ids, setIds, t.id); }}>{t.name}{!t.online && " (offline)"}</button>)}
      </div>
    </fieldset>
  );
}

export function SpokenComposer({ tablets }: { tablets: Tablet[] }) {
  const router = useRouter();
  const [text, setText] = useState("");
  const [all, setAll] = useState(true);
  const [ids, setIds] = useState<string[]>([]);
  const [rooms, setRooms] = useState<string[]>([]);
  const [priority, setPriority] = useState("normal");
  const [when, setWhen] = useState("");
  const [rate, setRate] = useState("");
  const [voice, setVoice] = useState("");
  const [chime, setChime] = useState(true);
  const [volume, setVolume] = useState<number | null>(null);
  const [msg, setMsg] = useState<{ tone: "ok" | "danger"; text: string }>();
  const [pending, start] = useTransition();
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); start(async () => {
      const r = await sendSpoken({ text, priority, targetAll: all, deviceIds: all ? [] : ids, rooms: all ? [] : rooms, scheduledFor: when ? new Date(when).toISOString() : null,
        rate: rate ? Number(rate) : null, voice: voice || null, chime, volume, dedupeKey: `${Date.now()}:${text}`.slice(0, 100) });
      setMsg(r.error ? { tone: "danger", text: r.error } : { tone: "ok", text: when ? "Scheduled." : "Sent. Playback status appears below." });
      if (!r.error) { setText(""); setWhen(""); router.refresh(); }
    }); }}>
      <Field id="sp-text" label="What to say">{(a) => <Textarea {...a} rows={2} maxLength={500} value={text} onChange={(e) => setText(e.target.value)} placeholder="Dinner is ready, come to the kitchen!" />}</Field>
      <Targets tablets={tablets} all={all} setAll={setAll} ids={ids} setIds={setIds} rooms={rooms} setRooms={setRooms} />
      <div className="grid gap-3 sm:grid-cols-3">
        <Field id="sp-pri" label="Priority" hint="Urgent plays during quiet hours.">{(a) => <Select {...a} value={priority} onChange={(e) => setPriority(e.target.value)}><option value="low">Low</option><option value="normal">Normal</option><option value="high">High</option><option value="urgent">Urgent</option></Select>}</Field>
        <Field id="sp-when" label="When" optional hint="Leave empty to play now.">{(a) => <Input {...a} type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} />}</Field>
        <Field id="sp-rate" label="Speech speed">{(a) => <Select {...a} value={rate} onChange={(e) => setRate(e.target.value)}><option value="">Device setting</option>{[0.75, 0.9, 1, 1.15, 1.3].map((r) => <option key={r} value={r}>{r}×</option>)}</Select>}</Field>
      </div>
      <details className="rounded-2xl border border-line p-3"><summary className="cursor-pointer text-sm font-semibold">Voice, chime and volume</summary>
        <div className="mt-3 space-y-3">
          <Field id="sp-voice" label="Voice" optional hint="Leave empty for each tablet's configured voice.">{(a) => <Input {...a} value={voice} onChange={(e) => setVoice(e.target.value)} maxLength={120} />}</Field>
          <Checkbox label="Chime first" checked={chime} onChange={(e) => setChime(e.target.checked)} />
          <Checkbox label="Play at a set volume, then restore the previous level (Android app)" checked={volume != null} onChange={(e) => setVolume(e.target.checked ? 70 : null)} />
          {volume != null && <Field id="sp-vol" label={`Announcement volume: ${volume}%`}>{(a) => <input {...a} type="range" min={0} max={100} value={volume} onChange={(e) => setVolume(Number(e.target.value))} className="h-11 w-full" />}</Field>}
        </div>
      </details>
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      <Button type="submit" disabled={pending || !text.trim() || (!all && !ids.length && !rooms.length)}><Send className="h-4 w-4" />{when ? "Schedule announcement" : "Announce now"}</Button>
    </form>
  );
}

export function SentList({ items, tablets }: { items: Sent[]; tablets: Tablet[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const name = (id: string) => tablets.find((t) => t.id === id)?.name ?? "Removed device";
  if (!items.length) return <p className="text-muted">No announcements yet.</p>;
  return (
    <ul className="divide-y divide-line" data-testid="spoken-history">
      {items.map((a) => (
        <li key={a.id} className="py-3">
          <div className="flex flex-wrap items-start gap-2">
            <p className="min-w-0 flex-1 font-semibold">{a.text}</p>
            {a.priority !== "normal" && <Badge tone={a.priority === "urgent" ? "danger" : "neutral"}>{a.priority}</Badge>}
            {a.source !== "manual" && a.source !== "schedule" && <Badge tone="info">Automatic</Badge>}
            {a.status === "scheduled" && <Badge>Scheduled {new Date(a.scheduled_for).toLocaleString()}</Badge>}
            {a.status === "cancelled" && <Badge>Cancelled</Badge>}
            {a.status === "scheduled" && a.cancellable && <Button size="sm" variant="ghost" disabled={pending} onClick={() => start(async () => { await cancelSpoken(a.id); router.refresh(); })}>Cancel</Button>}
          </div>
          <p className="text-xs text-muted">{new Date(a.scheduled_for).toLocaleString()} · {a.target_all ? "All tablets" : [...a.target_rooms.map((r) => `Room ${r}`), ...a.target_device_ids.map(name)].join(", ")}</p>
          {a.deliveries.length > 0 && <div className="mt-1 flex flex-wrap gap-1.5">{a.deliveries.map((d) => (
            <span key={d.device_id} title={d.detail ?? undefined}><Badge tone={STATUS[d.status]?.tone ?? "neutral"}>{name(d.device_id)}: {STATUS[d.status]?.label ?? d.status}</Badge></span>
          ))}</div>}
          {a.status === "sent" && a.deliveries.length === 0 && <p className="text-xs text-warning">No tablet matched these targets.</p>}
        </li>
      ))}
    </ul>
  );
}

function RuleForm({ r, tablets, onDone }: { r?: RuleRow; tablets: Tablet[]; onDone: () => void }) {
  const router = useRouter();
  const [kind, setKind] = useState(r?.kind ?? "bedtime");
  const [label, setLabel] = useState(r?.label ?? "Bedtime");
  const [time, setTime] = useState(r?.time?.slice(0, 5) ?? "20:00");
  const [mb, setMb] = useState(String(r?.minutes_before ?? 15));
  const [weekdays, setWeekdays] = useState<number[]>(r?.weekdays ?? [0, 1, 2, 3, 4, 5, 6]);
  const [text, setText] = useState(r?.text ?? "Time to get ready for bed.");
  const [all, setAll] = useState(r?.target_all ?? true);
  const [ids, setIds] = useState<string[]>(r?.target_device_ids ?? []);
  const [rooms, setRooms] = useState<string[]>(r?.target_rooms ?? []);
  const [priority, setPriority] = useState(r?.priority ?? "normal");
  const [err, setErr] = useState<string>();
  const [pending, start] = useTransition();
  const needsText = kind === "bedtime" || kind === "custom";
  return (
    <DialogContent title={r ? "Edit automatic announcement" : "New automatic announcement"} wide>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); start(async () => {
        const res = await saveRule(r?.id ?? null, { kind, label, time, minutesBefore: mb, weekdays, text: needsText ? text : null, targetAll: all, deviceIds: all ? [] : ids, rooms: all ? [] : rooms, priority });
        if (res.error) setErr(res.error); else { onDone(); router.refresh(); }
      }); }}>
        {err && <Alert tone="danger">{err}</Alert>}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field id="ru-kind" label="What">{(a) => <Select {...a} value={kind} disabled={Boolean(r)} onChange={(e) => setKind(e.target.value)}>{Object.entries(KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>}</Field>
          <Field id="ru-label" label="Name">{(a) => <Input {...a} value={label} onChange={(e) => setLabel(e.target.value)} maxLength={60} required />}</Field>
          {kind === "event"
            ? <Field id="ru-mb" label="Minutes before the event" hint="Only shared calendars; private events are never read aloud.">{(a) => <Input {...a} type="number" min={1} max={240} value={mb} onChange={(e) => setMb(e.target.value)} />}</Field>
            : <Field id="ru-time" label="At">{(a) => <Input {...a} type="time" value={time} onChange={(e) => setTime(e.target.value)} required />}</Field>}
          <Field id="ru-pri" label="Priority">{(a) => <Select {...a} value={priority} onChange={(e) => setPriority(e.target.value)}><option value="low">Low</option><option value="normal">Normal</option><option value="high">High</option><option value="urgent">Urgent (plays in quiet hours)</option></Select>}</Field>
        </div>
        {needsText ? <Field id="ru-text" label="What to say">{(a) => <Textarea {...a} rows={2} maxLength={300} value={text} onChange={(e) => setText(e.target.value)} />}</Field>
          : <p className="text-sm text-muted">The wording is built from what&apos;s actually planned or due. If there&apos;s nothing to say, nothing plays.</p>}
        <fieldset><legend className="mb-2 text-sm font-semibold">Days</legend>
          <div className="flex flex-wrap gap-2">{WEEKDAY_LABELS.map((d, i) => (
            <button key={d} type="button" aria-pressed={weekdays.includes(i)} onClick={() => setWeekdays((w) => (w.includes(i) ? w.filter((x) => x !== i) : [...w, i]))}
              className={cn("h-11 w-14 rounded-full border font-semibold", weekdays.includes(i) ? "border-accent bg-accent-soft" : "border-line bg-card text-muted")}>{d}</button>
          ))}</div>
        </fieldset>
        <Targets tablets={tablets} all={all} setAll={setAll} ids={ids} setIds={setIds} rooms={rooms} setRooms={setRooms} />
        <div className="flex justify-end"><Button type="submit" disabled={pending}>{r ? "Save" : "Add"}</Button></div>
      </form>
    </DialogContent>
  );
}

export function RulesList({ rules, tablets }: { rules: RuleRow[]; tablets: Tablet[] }) {
  const router = useRouter();
  const [editing, setEditing] = useState<RuleRow | "new" | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="space-y-3">
      <div className="flex justify-end"><Button onClick={() => setEditing("new")}><Plus className="h-4 w-4" />New automatic announcement</Button></div>
      {rules.length === 0 ? <p className="text-muted">None yet. Add a bedtime call, tonight&apos;s dinner, chore reminders, house jobs or event reminders.</p> : (
        <ul className="divide-y divide-line">{rules.map((r) => (
          <li key={r.id} className={cn("flex flex-wrap items-center gap-2 py-2", !r.active && "opacity-60")}>
            <div className="min-w-0 flex-1">
              <p className="font-semibold">{r.label} <span className="text-sm font-normal text-muted">· {KINDS[r.kind]}</span></p>
              <p className="text-xs text-muted">{r.kind === "event" ? `${r.minutes_before} min before events` : `At ${r.time?.slice(0, 5)}`} · {r.weekdays.length === 7 ? "Every day" : r.weekdays.map((d) => WEEKDAY_LABELS[d]).join(", ")} · {r.target_all ? "All tablets" : "Selected tablets"}</p>
            </div>
            <Button size="sm" variant="ghost" onClick={() => setEditing(r)}>Edit</Button>
            <Button size="sm" variant="secondary" disabled={pending} onClick={() => start(async () => { await setRuleActive(r.id, !r.active); router.refresh(); })}>{r.active ? "Pause" : "Resume"}</Button>
            <Button size="sm" variant="ghost" aria-label={`Delete ${r.label}`} disabled={pending} onClick={() => { if (confirm(`Delete "${r.label}"?`)) start(async () => { await deleteRule(r.id); router.refresh(); }); }}><Trash2 className="h-4 w-4" /></Button>
          </li>
        ))}</ul>
      )}
      <Dialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)}>
        {editing && <RuleForm key={editing === "new" ? "new" : editing.id} r={editing === "new" ? undefined : editing} tablets={tablets} onDone={() => setEditing(null)} />}
      </Dialog>
    </div>
  );
}
