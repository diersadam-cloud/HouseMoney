"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Pencil, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Alert, Badge } from "@/components/ui/badge";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Checkbox, Field, Input, Select } from "@/components/ui/field";
import { deleteChore, saveChore, saveReward, setChoreActive, setRewardActive } from "@/modules/chores/actions";
import { describeSchedule, WEEKDAY_LABELS, type ChoreFrequency } from "@/lib/chores/schedule";
import type { BoardChore, ChoreBoard } from "@/lib/chores/data";
import { cn } from "@/lib/utils";

function ChoreForm({ c, people, today, onDone }: { c?: BoardChore; people: ChoreBoard["people"]; today: string; onDone: () => void }) {
  const router = useRouter();
  const [title, setTitle] = useState(c?.title ?? "");
  const [emoji, setEmoji] = useState(c?.emoji ?? "");
  const [points, setPoints] = useState(String(c?.points ?? 1));
  const [assignee, setAssignee] = useState(c?.assigneeId ?? "");
  const [frequency, setFrequency] = useState<ChoreFrequency>(c?.frequency ?? "daily");
  const [weekdays, setWeekdays] = useState<number[]>(c?.weekdays ?? [1, 2, 3, 4, 5]);
  const [startDate, setStartDate] = useState(c?.startDate ?? today);
  const [approval, setApproval] = useState(c?.requiresApproval ?? true);
  const [err, setErr] = useState<string>();
  const [pending, start] = useTransition();
  return (
    <DialogContent title={c ? "Edit chore" : "New chore"}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); start(async () => {
        const r = await saveChore(c?.id ?? null, { title, emoji: emoji || null, points, assigneeMemberId: assignee || null, frequency, weekdays, startDate, requiresApproval: approval });
        if (r.error) setErr(r.error); else { onDone(); router.refresh(); }
      }); }}>
        {err && <Alert tone="danger">{err}</Alert>}
        <div className="grid grid-cols-[1fr_5rem] gap-3">
          <Field id="c-title" label="Chore">{(a) => <Input {...a} value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={80} placeholder="Feed the dog" />}</Field>
          <Field id="c-emoji" label="Icon" optional>{(a) => <Input {...a} value={emoji} onChange={(e) => setEmoji(e.target.value)} maxLength={8} placeholder="🐶" />}</Field>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field id="c-who" label="Who">{(a) => <Select {...a} value={assignee} onChange={(e) => setAssignee(e.target.value)}><option value="">Anyone</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select>}</Field>
          <Field id="c-points" label="Points">{(a) => <Input {...a} type="number" min={0} max={1000} value={points} onChange={(e) => setPoints(e.target.value)} />}</Field>
          <Field id="c-freq" label="Repeats">{(a) => (
            <Select {...a} value={frequency} onChange={(e) => setFrequency(e.target.value as ChoreFrequency)}>
              <option value="daily">Every day</option><option value="weekly">On certain days</option><option value="monthly">Monthly</option><option value="once">Just once</option>
            </Select>
          )}</Field>
          <Field id="c-start" label={frequency === "once" ? "On" : "Starting"}>{(a) => <Input {...a} type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} required />}</Field>
        </div>
        {frequency === "weekly" && (
          <fieldset><legend className="mb-2 text-sm font-semibold">Days</legend>
            <div className="flex flex-wrap gap-2">{WEEKDAY_LABELS.map((d, i) => (
              <button key={d} type="button" aria-pressed={weekdays.includes(i)} onClick={() => setWeekdays((w) => (w.includes(i) ? w.filter((x) => x !== i) : [...w, i]))}
                className={cn("h-11 w-14 rounded-full border font-semibold", weekdays.includes(i) ? "border-accent bg-accent-soft" : "border-line bg-card text-muted")}>{d}</button>
            ))}</div>
          </fieldset>
        )}
        <Checkbox label="A grown-up checks it before points count" checked={approval} onChange={(e) => setApproval(e.target.checked)} />
        <div className="flex justify-end"><Button type="submit" disabled={pending}>{c ? "Save" : "Add chore"}</Button></div>
      </form>
    </DialogContent>
  );
}

function RewardForm({ onDone }: { onDone: () => void }) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [emoji, setEmoji] = useState("");
  const [cost, setCost] = useState("10");
  const [err, setErr] = useState<string>();
  const [pending, start] = useTransition();
  return (
    <DialogContent title="New reward">
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); start(async () => {
        const r = await saveReward(null, { title, emoji: emoji || null, cost });
        if (r.error) setErr(r.error); else { onDone(); router.refresh(); }
      }); }}>
        {err && <Alert tone="danger">{err}</Alert>}
        <div className="grid grid-cols-[1fr_5rem] gap-3">
          <Field id="r-title" label="Reward">{(a) => <Input {...a} value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={80} placeholder="Pick the movie" />}</Field>
          <Field id="r-emoji" label="Icon" optional>{(a) => <Input {...a} value={emoji} onChange={(e) => setEmoji(e.target.value)} maxLength={8} placeholder="🎬" />}</Field>
        </div>
        <Field id="r-cost" label="Cost in points">{(a) => <Input {...a} type="number" min={1} max={100000} value={cost} onChange={(e) => setCost(e.target.value)} />}</Field>
        <div className="flex justify-end"><Button type="submit" disabled={pending}>Add reward</Button></div>
      </form>
    </DialogContent>
  );
}

export function ManageChores({ board, canDelete, canManage }: { board: ChoreBoard; canDelete: boolean; canManage: boolean }) {
  const router = useRouter();
  const [editing, setEditing] = useState<BoardChore | "new" | null>(null);
  const [rewardOpen, setRewardOpen] = useState(false);
  const [err, setErr] = useState<string>();
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<{ error?: string }>) => start(async () => { const r = await fn(); if (r.error) setErr(r.error); else { setErr(undefined); router.refresh(); } });
  const name = (id: string | null) => (id ? board.people.find((p) => p.id === id)?.name ?? "Someone" : "Anyone");
  return (
    <div className="space-y-8">
      {err && <Alert tone="danger">{err}</Alert>}
      <section>
        <div className="mb-3 flex items-center justify-between"><h2 className="font-display text-xl">Chores</h2><Button onClick={() => setEditing("new")}><Plus className="h-4 w-4" />New chore</Button></div>
        {board.all.length === 0 ? <p className="text-muted">No chores yet.</p> : (
          <ul className="divide-y divide-line">
            {board.all.map((c) => (
              <li key={c.id} className={cn("flex flex-wrap items-center gap-3 py-3", !c.active && "opacity-60")}>
                <span aria-hidden className="text-xl">{c.emoji || "✓"}</span>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{c.title} {!c.active && <Badge>Paused</Badge>}</p>
                  <p className="text-xs text-muted">{name(c.assigneeId)} · {describeSchedule({ frequency: c.frequency, weekdays: c.weekdays, start_date: c.startDate })} · {c.points} points{c.requiresApproval ? "" : " · no check needed"}</p>
                </div>
                <Button size="sm" variant="ghost" aria-label={`Edit ${c.title}`} onClick={() => setEditing(c)}><Pencil className="h-4 w-4" />Edit</Button>
                <Button size="sm" variant="secondary" disabled={pending} onClick={() => run(() => setChoreActive(c.id, !c.active))}>{c.active ? "Pause" : "Resume"}</Button>
                {canDelete && <Button size="sm" variant="ghost" disabled={pending} onClick={() => { if (confirm(`Delete "${c.title}" and its history? Points it earned will be removed. Pause it instead to keep them.`)) run(() => deleteChore(c.id)); }}>Delete</Button>}
              </li>
            ))}
          </ul>
        )}
      </section>
      {canManage && (
        <section>
          <div className="mb-3 flex items-center justify-between"><h2 className="font-display text-xl">Rewards</h2><Button onClick={() => setRewardOpen(true)}><Plus className="h-4 w-4" />New reward</Button></div>
          {board.rewards.length === 0 ? <p className="text-muted">No rewards yet.</p> : (
            <ul className="divide-y divide-line">
              {board.rewards.map((r) => (
                <li key={r.id} className={cn("flex items-center gap-3 py-3", !r.active && "opacity-60")}>
                  <span aria-hidden className="text-xl">{r.emoji || "🎁"}</span>
                  <p className="flex-1 font-semibold">{r.title} <span className="text-sm font-normal text-muted">· {r.cost} points</span> {!r.active && <Badge>Retired</Badge>}</p>
                  <Button size="sm" variant="secondary" disabled={pending} onClick={() => run(() => setRewardActive(r.id, !r.active))}>{r.active ? "Retire" : "Bring back"}</Button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
      <Dialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)}>
        {editing && <ChoreForm key={editing === "new" ? "new" : editing.id} c={editing === "new" ? undefined : editing} people={board.people} today={board.today} onDone={() => setEditing(null)} />}
      </Dialog>
      <Dialog open={rewardOpen} onOpenChange={setRewardOpen}>{rewardOpen && <RewardForm onDone={() => setRewardOpen(false)} />}</Dialog>
    </div>
  );
}
