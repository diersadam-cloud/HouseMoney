"use client";
import { useOptimistic, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, PartyPopper } from "lucide-react";
import { MemberAvatar } from "@/components/ui/avatar";
import { checkStep } from "@/modules/chores/actions";
import type { BoardRoutine, ChoreBoard } from "@/lib/chores/data";
import type { Viewer } from "./board";
import { Confetti, useOncePerDay } from "@/components/celebrate/confetti";
import { cn } from "@/lib/utils";

const TIME_LABEL: Record<string, string> = { morning: "Morning", afternoon: "After school", evening: "Bedtime", any: "Any time" };

export function RoutineCard({ r, person, viewer, large, today }: { r: BoardRoutine; person?: ChoreBoard["people"][number]; viewer: Viewer; large?: boolean; today: string }) {
  const router = useRouter();
  const [err, setErr] = useState<string>();
  const [, start] = useTransition();
  const [steps, toggle] = useOptimistic(r.steps, (cur, id: string) => cur.map((s) => (s.id === id ? { ...s, checked: !s.checked } : s)));
  const can = viewer.canEdit && (!viewer.memberId || viewer.memberId === r.memberId || viewer.canManage);
  const done = steps.every((s) => s.checked);
  const [fire, stop] = useOncePerDay(`routine:${r.id}`, done, today);
  return (
    <section aria-label={`${person?.name ?? ""} ${r.title}`.trim()} className={cn("min-w-0 rounded-3xl p-4", done ? "bg-ok-soft" : "bg-elevated")} data-testid={`routine-${r.title}`}>
      <h3 className={cn("mb-3 flex items-center gap-2 font-display", large ? "text-2xl" : "text-lg")}>
        {person && <MemberAvatar name={person.name} color={person.color} emoji={person.emoji} size="sm" />}
        <span className="min-w-0 flex-1 break-words">{r.emoji && `${r.emoji} `}{r.title}<span className="ml-2 text-sm font-sans font-semibold text-muted">{TIME_LABEL[r.timeOfDay]}</span></span>
        <span className="shrink-0 text-sm font-semibold text-muted">{steps.filter((s) => s.checked).length}/{steps.length}</span>
      </h3>
      <ol className={cn("grid gap-2", large ? "grid-cols-2 sm:grid-cols-3" : "grid-cols-2 sm:grid-cols-3")}>
        {steps.map((s, i) => (
          <li key={s.id}>
            <button type="button" role="checkbox" aria-checked={s.checked} aria-label={`${i + 1}. ${s.title}`} disabled={!can}
              onClick={() => start(async () => { toggle(s.id); const res = await checkStep(s.id, !s.checked); if (res.error) setErr(res.error); router.refresh(); })}
              className={cn("relative flex w-full flex-col items-center justify-center gap-1 rounded-2xl border-2 p-3 text-center font-semibold transition", large ? "min-h-32 text-lg" : "min-h-24",
                s.checked ? "border-ok bg-ok/10 text-ok" : "border-line bg-card hover:border-accent")}>
              <span aria-hidden className={large ? "text-4xl" : "text-3xl"}>{s.emoji || `${i + 1}`}</span>
              <span className={cn("break-words", s.checked && "line-through")}>{s.title}</span>
              {s.checked && <Check aria-hidden className="absolute right-2 top-2 h-5 w-5" />}
            </button>
          </li>
        ))}
      </ol>
      {fire && <Confetti onDone={stop} />}
      {done && <p role="status" className="mt-3 flex items-center gap-2 font-semibold text-ok"><PartyPopper className="h-5 w-5" />All done!{r.bonusPoints > 0 && ` +${r.bonusPoints} points`}</p>}
      {err && <p role="alert" className="mt-2 text-sm text-danger">{err}</p>}
    </section>
  );
}

export function RoutinesBoard({ board, viewer, large }: { board: ChoreBoard; viewer: Viewer; large?: boolean }) {
  const today = board.routines.filter((r) => r.dueToday && r.steps.length);
  if (!today.length) return <p className="py-4 text-center text-muted">No routines today.</p>;
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {today.map((r) => <RoutineCard key={r.id} r={r} person={board.people.find((p) => p.id === r.memberId)} viewer={viewer} large={large} today={board.today} />)}
    </div>
  );
}
