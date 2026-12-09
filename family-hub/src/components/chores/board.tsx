"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Flame, Gift, Hourglass, PartyPopper, Star, Undo2, X } from "lucide-react";
import { Confetti, useOncePerDay } from "@/components/celebrate/confetti";
import { Button } from "@/components/ui/button";
import { Alert, Badge } from "@/components/ui/badge";
import { MemberAvatar } from "@/components/ui/avatar";
import { completeChore, requestReward, reviewCompletion, reviewRedemption, undoCompletion } from "@/modules/chores/actions";
import type { BoardChore, ChoreBoard } from "@/lib/chores/data";
import { cn } from "@/lib/utils";

type Person = ChoreBoard["people"][number];
export interface Viewer { memberId: string | null; deviceId: string | null; canEdit: boolean; canManage: boolean }

function useAct() {
  const router = useRouter();
  const [err, setErr] = useState<string>();
  const [pending, start] = useTransition();
  const act = (fn: () => Promise<{ error?: string }>, ok?: () => void) => start(async () => {
    const r = await fn();
    if (r.error) setErr(r.error); else { setErr(undefined); ok?.(); router.refresh(); }
  });
  return { err, pending, act };
}

/** One chore for today: Done (with a "who did it?" picker on shared screens), status and undo. */
export function ChoreCard({ c, people, viewer, large }: { c: BoardChore; people: Person[]; viewer: Viewer; large?: boolean }) {
  const { err, pending, act } = useAct();
  const [choosing, setChoosing] = useState(false);
  const name = (id: string | null) => people.find((p) => p.id === id)?.name ?? "Someone";
  const mustChoose = !c.assigneeId && !viewer.memberId;
  const canUndo = c.done && (viewer.canManage || (c.done.status === "pending" && (c.done.memberId === viewer.memberId || (viewer.deviceId && c.done.markedByDevice === viewer.deviceId))));
  const assignedElsewhere = c.assigneeId && viewer.memberId && c.assigneeId !== viewer.memberId && !viewer.canManage;
  return (
    <li className={cn("min-w-0 rounded-2xl border p-3", c.done ? (c.done.status === "approved" ? "border-ok/40 bg-ok-soft" : "border-warning/40 bg-warning-soft") : "border-line bg-card")} data-testid={`chore-${c.title}`}>
      <div className="flex items-center gap-3">
        <span aria-hidden className={cn("flex shrink-0 items-center justify-center rounded-xl bg-ink/5", large ? "h-12 w-12 text-2xl" : "h-10 w-10 text-xl")}>{c.emoji || "✓"}</span>
        <div className="min-w-0 flex-1">
          <p className={cn("break-words font-semibold", large && "text-lg")}>{c.title}</p>
          <p className="text-xs text-muted">
            {c.points} {c.points === 1 ? "point" : "points"}
            {c.done && (c.done.status === "approved" ? ` · Done by ${name(c.done.memberId)}` : ` · ${name(c.done.memberId)} — waiting for a grown-up to check`)}
          </p>
        </div>
        {c.done ? (
          <>
            {c.done.status === "approved" ? <Check aria-label="Done" className="h-6 w-6 text-ok" /> : <Hourglass aria-label="Waiting for approval" className="h-5 w-5 text-warning" />}
            {canUndo && <button type="button" aria-label={`Undo ${c.title}`} disabled={pending} onClick={() => act(() => undoCompletion(c.done!.id))} className="flex h-10 w-10 items-center justify-center rounded-full hover:bg-ink/5"><Undo2 className="h-4 w-4" /></button>}
          </>
        ) : viewer.canEdit && !assignedElsewhere ? (
          <Button size={large ? "md" : "sm"} disabled={pending} onClick={() => (mustChoose ? setChoosing((v) => !v) : act(() => completeChore(c.id)))}>Done</Button>
        ) : null}
      </div>
      {choosing && !c.done && (
        <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Who did it?">
          <span className="w-full text-sm font-semibold">Who did it?</span>
          {people.map((p) => (
            <button key={p.id} type="button" disabled={pending} onClick={() => act(() => completeChore(c.id, p.id), () => setChoosing(false))}
              className="inline-flex h-11 items-center gap-2 rounded-full border border-line bg-card pl-1 pr-4 font-semibold hover:border-accent">
              <MemberAvatar name={p.name} color={p.color} emoji={p.emoji} size="sm" />{p.name}
            </button>
          ))}
        </div>
      )}
      {err && <p role="alert" className="mt-2 text-sm text-danger">{err}</p>}
    </li>
  );
}

export function TodayBoard({ board, viewer, large }: { board: ChoreBoard; viewer: Viewer; large?: boolean }) {
  const groups = [
    ...board.people.map((p) => ({ key: p.id, person: p as Person | null, chores: board.dueToday.filter((c) => c.assigneeId === p.id) })),
    { key: "anyone", person: null, chores: board.dueToday.filter((c) => !c.assigneeId) },
  ].filter((g) => g.chores.length);
  const allDone = board.dueToday.length > 0 && board.dueToday.every((c) => c.done);
  if (!groups.length) return <p className="py-6 text-center text-muted">No chores today.</p>;
  return (
    <>
    <AllDone today={board.today} allDone={allDone} />
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      {groups.map((g) => (
        <section key={g.key} aria-label={g.person ? `${g.person.name}'s chores` : "Anyone can do these"} className="min-w-0 rounded-3xl bg-elevated p-4">
          <h3 className="mb-3 flex items-center gap-2 font-display text-lg">
            {g.person ? <><MemberAvatar name={g.person.name} color={g.person.color} emoji={g.person.emoji} size="sm" />{g.person.name}<span className="ml-auto flex items-center gap-3 text-sm font-semibold text-muted">{g.person.streak > 1 && <span title={`${g.person.streak} days in a row`} aria-label={`${g.person.streak}-day streak`}><Flame className="mr-0.5 inline h-4 w-4 text-warm" />{g.person.streak}</span>}<span><Star className="mr-1 inline h-4 w-4 text-warm" />{g.person.balance}</span></span></> : "Anyone"}
          </h3>
          <ul className="space-y-2">{g.chores.map((c) => <ChoreCard key={c.id} c={c} people={board.people} viewer={viewer} large={large} />)}</ul>
        </section>
      ))}
    </div>
    </>
  );
}

function AllDone({ today, allDone }: { today: string; allDone: boolean }) {
  const [fire, stop] = useOncePerDay("all-chores", allDone, today);
  return (
    <>
      {fire && <Confetti onDone={stop} />}
      {allDone && <p role="status" className="mb-4 flex items-center gap-2 rounded-2xl bg-ok-soft p-3 font-semibold text-ok"><PartyPopper className="h-5 w-5" />Every chore is done today. Amazing work, everyone!</p>}
    </>
  );
}

export function Approvals({ board }: { board: ChoreBoard }) {
  const { err, pending, act } = useAct();
  const name = (id: string) => board.people.find((p) => p.id === id)?.name ?? "Someone";
  const reqs = board.redemptions.filter((r) => r.status === "requested");
  if (!board.pending.length && !reqs.length) return <p className="text-muted">Nothing waiting for approval.</p>;
  const buttons = (onYes: () => void, onNo: () => void, label: string) => (
    <div className="flex gap-2">
      <Button size="sm" disabled={pending} onClick={onYes} aria-label={`Approve ${label}`}><Check className="h-4 w-4" />Approve</Button>
      <Button size="sm" variant="secondary" disabled={pending} onClick={onNo} aria-label={`Reject ${label}`}><X className="h-4 w-4" />Reject</Button>
    </div>
  );
  return (
    <div className="space-y-3">
      {err && <Alert tone="danger">{err}</Alert>}
      <ul className="divide-y divide-line">
        {board.pending.map((p) => (
          <li key={p.id} className="flex flex-wrap items-center gap-3 py-3">
            <div className="min-w-0 flex-1"><p className="font-semibold">{name(p.memberId)}: {p.choreTitle}</p><p className="text-xs text-muted">{p.date} · {p.points} points</p></div>
            {buttons(() => act(() => reviewCompletion(p.id, true)), () => act(() => reviewCompletion(p.id, false)), `${p.choreTitle} by ${name(p.memberId)}`)}
          </li>
        ))}
        {reqs.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center gap-3 py-3">
            <div className="min-w-0 flex-1"><p className="font-semibold"><Gift className="mr-1 inline h-4 w-4" />{name(r.memberId)} wants {r.rewardTitle}</p><p className="text-xs text-muted">{r.cost} points (held until you decide)</p></div>
            {buttons(() => act(() => reviewRedemption(r.id, true)), () => act(() => reviewRedemption(r.id, false)), `${r.rewardTitle} for ${name(r.memberId)}`)}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function RewardsShelf({ board, viewer }: { board: ChoreBoard; viewer: Viewer }) {
  const { err, pending, act } = useAct();
  const [forWhom, setForWhom] = useState(viewer.memberId ?? "");
  const me = board.people.find((p) => p.id === (viewer.canManage ? forWhom : viewer.memberId));
  const active = board.rewards.filter((r) => r.active);
  if (!active.length) return <p className="text-muted">No rewards yet.{viewer.canManage && " Add some under Manage chores & rewards."}</p>;
  return (
    <div className="space-y-3">
      {err && <Alert tone="danger">{err}</Alert>}
      {viewer.canManage && (
        <label className="flex items-center gap-2 text-sm font-semibold">For
          <select className="h-10 rounded-xl border border-line bg-card px-3" value={forWhom} onChange={(e) => setForWhom(e.target.value)}>
            {board.people.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.balance})</option>)}
          </select>
        </label>
      )}
      {!viewer.memberId && <p className="text-sm text-muted">Switch to your profile to ask for a reward.</p>}
      <ul className="space-y-2">
        {active.map((r) => {
          const short = me ? me.balance < r.cost : true;
          return (
            <li key={r.id} className="flex items-center gap-3 rounded-2xl border border-line bg-card p-3">
              <span aria-hidden className="text-2xl">{r.emoji || "🎁"}</span>
              <div className="min-w-0 flex-1"><p className="break-words font-semibold">{r.title}</p><p className="text-xs text-muted">{r.cost} points</p></div>
              {viewer.canEdit && viewer.memberId && (
                <Button size="sm" variant={short ? "secondary" : "primary"} disabled={pending || short} aria-label={`Get ${r.title}`}
                  onClick={() => act(() => requestReward(r.id, viewer.canManage ? forWhom || null : null))}>{short ? "Need more" : viewer.canManage ? "Give" : "Ask"}</Button>
              )}
            </li>
          );
        })}
      </ul>
      {board.redemptions.length > 0 && (
        <details className="text-sm"><summary className="cursor-pointer font-semibold">Recent rewards</summary>
          <ul className="mt-2 space-y-1">{board.redemptions.slice(0, 10).map((r) => (
            <li key={r.id}>{board.people.find((p) => p.id === r.memberId)?.name ?? "Someone"}: {r.rewardTitle} <Badge tone={r.status === "approved" ? "ok" : r.status === "requested" ? "warning" : "neutral"}>{r.status === "requested" ? "waiting" : r.status}</Badge></li>
          ))}</ul>
        </details>
      )}
    </div>
  );
}
