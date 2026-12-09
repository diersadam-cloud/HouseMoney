"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, History, Pencil, Plus, Wrench } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Alert, Badge } from "@/components/ui/badge";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { completeTask, deleteTask, saveTask, setTaskActive } from "@/modules/house/actions";
import { cn } from "@/lib/utils";

export interface Task {
  id: string; title: string; notes: string | null; area: string | null; interval_days: number | null; next_due: string; remind_days_before: number;
  assignee_member_id: string | null; active: boolean; logs: { done_on: string; done_by: string | null; notes: string | null; cost_cents: number | null }[];
}
const INTERVALS = [[null, "Just once"], [7, "Every week"], [30, "Every month"], [90, "Every 3 months"], [180, "Every 6 months"], [365, "Every year"]] as const;
const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86400_000);
export function dueLabel(today: string, due: string) {
  const d = daysBetween(today, due);
  return d < 0 ? `${-d} ${d === -1 ? "day" : "days"} overdue` : d === 0 ? "Due today" : d === 1 ? "Due tomorrow" : `Due in ${d} days`;
}
const every = (n: number | null) => (n == null ? "One-off" : INTERVALS.find(([v]) => v === n)?.[1] ?? `Every ${n} days`);

function TaskForm({ t, people, today, onDone }: { t?: Task; people: { id: string; name: string }[]; today: string; onDone: () => void }) {
  const router = useRouter();
  const [title, setTitle] = useState(t?.title ?? "");
  const [area, setArea] = useState(t?.area ?? "");
  const [interval, setInterval_] = useState(t ? String(t.interval_days ?? "") : "90");
  const [custom, setCustom] = useState(t?.interval_days != null && !INTERVALS.some(([v]) => v === t.interval_days));
  const [nextDue, setNextDue] = useState(t?.next_due ?? today);
  const [remind, setRemind] = useState(String(t?.remind_days_before ?? 3));
  const [who, setWho] = useState(t?.assignee_member_id ?? "");
  const [notes, setNotes] = useState(t?.notes ?? "");
  const [err, setErr] = useState<string>();
  const [pending, start] = useTransition();
  return (
    <DialogContent title={t ? "Edit house job" : "New house job"}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); start(async () => {
        const r = await saveTask(t?.id ?? null, { title, area: area || null, intervalDays: interval ? interval : null, nextDue, remindDaysBefore: remind, assigneeMemberId: who || null, notes: notes || null });
        if (r.error) setErr(r.error); else { onDone(); router.refresh(); }
      }); }}>
        {err && <Alert tone="danger">{err}</Alert>}
        <Field id="t-title" label="Job">{(a) => <Input {...a} value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={100} placeholder="Replace furnace filter" />}</Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field id="t-area" label="Where" optional>{(a) => <Input {...a} value={area} onChange={(e) => setArea(e.target.value)} maxLength={40} placeholder="Basement" />}</Field>
          <Field id="t-every" label="How often">{(a) => custom ? (
            <Input {...a} type="number" min={1} max={3650} value={interval} onChange={(e) => setInterval_(e.target.value)} aria-describedby="t-every-hint" />
          ) : (
            <Select {...a} value={interval} onChange={(e) => { if (e.target.value === "custom") { setCustom(true); setInterval_("60"); } else setInterval_(e.target.value); }}>
              {INTERVALS.map(([v, l]) => <option key={l} value={v ?? ""}>{l}</option>)}<option value="custom">Every … days</option>
            </Select>
          )}</Field>
          <Field id="t-due" label={t ? "Next due" : "First due"}>{(a) => <Input {...a} type="date" value={nextDue} onChange={(e) => setNextDue(e.target.value)} required />}</Field>
          <Field id="t-remind" label="Remind this many days before">{(a) => <Input {...a} type="number" min={0} max={60} value={remind} onChange={(e) => setRemind(e.target.value)} />}</Field>
          <Field id="t-who" label="Who usually does it">{(a) => <Select {...a} value={who} onChange={(e) => setWho(e.target.value)}><option value="">Any adult</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select>}</Field>
        </div>
        <Field id="t-notes" label="Notes" optional hint="Filter size, model numbers, where the shut-off valve is…">{(a) => <Textarea {...a} rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={2000} />}</Field>
        <div className="flex justify-end"><Button type="submit" disabled={pending}>{t ? "Save" : "Add job"}</Button></div>
      </form>
    </DialogContent>
  );
}

function DoneForm({ t, today, onDone }: { t: Task; today: string; onDone: () => void }) {
  const router = useRouter();
  const [doneOn, setDoneOn] = useState(today);
  const [notes, setNotes] = useState("");
  const [cost, setCost] = useState("");
  const [err, setErr] = useState<string>();
  const [pending, start] = useTransition();
  return (
    <DialogContent title={`Done: ${t.title}`} description={t.interval_days ? `The next one will be due ${every(t.interval_days).toLowerCase()} after this date.` : "This one-off job will be marked finished."}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); start(async () => {
        const r = await completeTask(t.id, { doneOn, notes: notes || null, cost: cost || null });
        if (r.error) setErr(r.error); else { onDone(); router.refresh(); }
      }); }}>
        {err && <Alert tone="danger">{err}</Alert>}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field id="dn-on" label="Done on">{(a) => <Input {...a} type="date" max={today} value={doneOn} onChange={(e) => setDoneOn(e.target.value)} required />}</Field>
          <Field id="dn-cost" label="Cost" optional>{(a) => <Input {...a} type="number" min={0} step="0.01" value={cost} onChange={(e) => setCost(e.target.value)} placeholder="0.00" />}</Field>
        </div>
        <Field id="dn-notes" label="Notes" optional>{(a) => <Input {...a} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={1000} placeholder="Used 16x25x1 MERV 11" />}</Field>
        <div className="flex justify-end"><Button type="submit" disabled={pending}><Check className="h-4 w-4" />Mark done</Button></div>
      </form>
    </DialogContent>
  );
}

export function MaintenanceBoard({ tasks, today, people, canCreate, canEdit, canDelete, currency }: {
  tasks: Task[]; today: string; people: { id: string; name: string }[]; canCreate: boolean; canEdit: boolean; canDelete: boolean; currency: string;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState<Task | "new" | null>(null);
  const [doing, setDoing] = useState<Task | null>(null);
  const [err, setErr] = useState<string>();
  const [pending, start] = useTransition();
  const name = (id: string | null) => (id ? people.find((p) => p.id === id)?.name ?? "Someone" : null);
  const money = (c: number) => new Intl.NumberFormat(undefined, { style: "currency", currency }).format(c / 100);
  const active = tasks.filter((t) => t.active).sort((a, b) => a.next_due.localeCompare(b.next_due));
  const finished = tasks.filter((t) => !t.active);
  return (
    <div className="space-y-6">
      {err && <Alert tone="danger">{err}</Alert>}
      {canCreate && <div className="flex justify-end"><Button onClick={() => setEditing("new")}><Plus className="h-4 w-4" />New house job</Button></div>}
      {active.length === 0 ? <p className="py-8 text-center text-muted">No house jobs yet. Add things like changing filters, testing smoke alarms or cleaning gutters, and Family Hub will remind you.</p> : (
        <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {active.map((t) => {
            const d = daysBetween(today, t.next_due);
            return (
              <li key={t.id} data-testid={`job-${t.title}`} className={cn("flex flex-col rounded-3xl bg-card p-5 shadow-card", d < 0 && "ring-2 ring-danger/50")}>
                <div className="flex items-start gap-3">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-accent-soft"><Wrench className="h-5 w-5" /></span>
                  <div className="min-w-0 flex-1">
                    <p className="break-words font-display text-lg">{t.title}</p>
                    <p className="text-sm text-muted">{[t.area, every(t.interval_days), name(t.assignee_member_id)].filter(Boolean).join(" · ")}</p>
                  </div>
                </div>
                <p className="mt-3"><Badge tone={d < 0 ? "danger" : d <= t.remind_days_before ? "warning" : "neutral"}>{dueLabel(today, t.next_due)}</Badge></p>
                {t.notes && <p className="mt-2 whitespace-pre-line text-sm text-muted">{t.notes}</p>}
                {t.logs.length > 0 && (
                  <details className="mt-2 text-sm"><summary className="cursor-pointer font-semibold"><History className="mr-1 inline h-4 w-4" />History</summary>
                    <ul className="mt-1 space-y-1">{t.logs.slice(0, 10).map((l, i) => (
                      <li key={i}>{l.done_on}{l.done_by && ` · ${name(l.done_by)}`}{l.cost_cents != null && ` · ${money(l.cost_cents)}`}{l.notes && ` · ${l.notes}`}</li>
                    ))}</ul>
                  </details>
                )}
                <div className="mt-auto flex flex-wrap gap-2 pt-4">
                  {canEdit && <Button size="sm" onClick={() => setDoing(t)}><Check className="h-4 w-4" />Done</Button>}
                  {canEdit && <Button size="sm" variant="ghost" aria-label={`Edit ${t.title}`} onClick={() => setEditing(t)}><Pencil className="h-4 w-4" />Edit</Button>}
                  {canEdit && <Button size="sm" variant="ghost" disabled={pending} onClick={() => start(async () => { const r = await setTaskActive(t.id, false); if (r.error) setErr(r.error); router.refresh(); })}>Pause</Button>}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {finished.length > 0 && (
        <details><summary className="cursor-pointer font-semibold">Finished and paused ({finished.length})</summary>
          <ul className="mt-2 divide-y divide-line">{finished.map((t) => (
            <li key={t.id} className="flex flex-wrap items-center gap-3 py-2">
              <span className="flex-1">{t.title} <span className="text-sm text-muted">· {t.logs[0] ? `last done ${t.logs[0].done_on}` : "never done"}</span></span>
              {canEdit && t.interval_days && <Button size="sm" variant="secondary" disabled={pending} onClick={() => start(async () => { await setTaskActive(t.id, true); router.refresh(); })}>Resume</Button>}
              {canDelete && <Button size="sm" variant="ghost" disabled={pending} onClick={() => { if (confirm(`Delete "${t.title}" and its history?`)) start(async () => { const r = await deleteTask(t.id); if (r.error) setErr(r.error); router.refresh(); }); }}>Delete</Button>}
            </li>
          ))}</ul>
        </details>
      )}
      <Dialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)}>
        {editing && <TaskForm key={editing === "new" ? "new" : editing.id} t={editing === "new" ? undefined : editing} people={people} today={today} onDone={() => setEditing(null)} />}
      </Dialog>
      <Dialog open={doing !== null} onOpenChange={(o) => !o && setDoing(null)}>
        {doing && <DoneForm key={doing.id} t={doing} today={today} onDone={() => setDoing(null)} />}
      </Dialog>
    </div>
  );
}
