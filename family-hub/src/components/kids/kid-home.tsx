import { Star, UtensilsCrossed, CalendarDays } from "lucide-react";
import type { AppContext } from "@/lib/session";
import type { DashboardData } from "@/lib/dashboard/data";
import { MemberAvatar } from "@/components/ui/avatar";
import { ChoreCard, RewardsShelf } from "@/components/chores/board";
import { RoutineCard } from "@/components/chores/routines";
import { fmtTime, formatMoney, localDateKey } from "@/lib/format";

/** Big, picture-first home for children: only their own chores, routines, points, day and dinner. */
export function KidHome({ ctx, d }: { ctx: AppContext; d: DashboardData }) {
  const me = ctx.member!;
  const b = d.chores;
  const viewer = d.choreViewer;
  const mine = b ? b.dueToday.filter((c) => c.assigneeId === me.id || !c.assigneeId) : [];
  const routines = b ? b.routines.filter((r) => r.dueToday && r.memberId === me.id) : [];
  const person = b?.people.find((p) => p.id === me.id);
  const today = d.occurrences.filter((o) => (o.allDay ? o.startDate! <= d.today && d.today < o.endDate! : localDateKey(o.start, d.tz) === d.today) && (o.memberIds.length === 0 || o.memberIds.includes(me.id)));
  const dinner = d.meals.filter((m) => m.date === d.today && m.slot === "dinner");
  const left = mine.filter((c) => !c.done).length;
  return (
    <div className="space-y-6 text-lg" data-testid="kid-home">
      <header className="flex flex-wrap items-center gap-4">
        <MemberAvatar name={me.display_name} color={me.color} emoji={me.avatar_emoji} size="xl" />
        <div>
          <h1 className="font-display text-5xl">Hi {me.display_name}!</h1>
          <p className="text-xl text-muted">{left === 0 ? (mine.length ? "All your jobs are done. Great work! 🎉" : "No jobs today.") : `${left} ${left === 1 ? "job" : "jobs"} to do today`}</p>
        </div>
        {person && (
          <div className="ml-auto rounded-3xl bg-card px-6 py-4 text-center shadow-card" aria-label={`${person.balance} points`}>
            <Star className="mx-auto h-8 w-8 text-warm" />
            <p className="font-display text-4xl">{person.balance}</p>
            <p className="text-sm text-muted">points{person.streak > 1 ? ` · 🔥 ${person.streak} days` : ""}</p>
            {(person.money !== 0 || person.minutes !== 0) && (
              <p className="mt-1 text-sm" data-testid="kid-allowance">💰 {formatMoney(person.money, b!.allowance.currency)} · 📺 {person.minutes} min</p>
            )}
          </div>
        )}
      </header>
      {routines.map((r) => <RoutineCard key={r.id} r={r} person={person} viewer={viewer} large today={b!.today} />)}
      {mine.length > 0 && (
        <section aria-label="My jobs" className="rounded-3xl bg-elevated p-5">
          <h2 className="mb-3 font-display text-2xl">My jobs</h2>
          <ul className="grid gap-3 md:grid-cols-2">{mine.map((c) => <ChoreCard key={c.id} c={c} people={b!.people} viewer={viewer} large />)}</ul>
        </section>
      )}
      <div className="grid gap-4 md:grid-cols-2">
        <section aria-label="Today" className="rounded-3xl bg-card p-5 shadow-card">
          <h2 className="mb-3 flex items-center gap-2 font-display text-2xl"><CalendarDays className="h-6 w-6 text-accent" />Today</h2>
          {today.length === 0 ? <p className="text-muted">Nothing special today.</p> : (
            <ul className="space-y-2">{today.map((o) => <li key={o.key} className="flex gap-3"><span className="w-24 shrink-0 font-semibold">{o.allDay ? "All day" : fmtTime(o.start, d.tz, d.clock24h)}</span><span>{o.title}</span></li>)}</ul>
          )}
        </section>
        <section aria-label="Dinner" className="rounded-3xl bg-card p-5 shadow-card">
          <h2 className="mb-3 flex items-center gap-2 font-display text-2xl"><UtensilsCrossed className="h-6 w-6 text-accent" />Dinner</h2>
          <p className="text-2xl">{dinner.length ? dinner.map((m) => m.title).join(" and ") : "Not decided yet"}</p>
        </section>
      </div>
      {b && b.rewards.some((r) => r.active) && (
        <section aria-label="Rewards" className="rounded-3xl bg-card p-5 shadow-card">
          <h2 className="mb-3 font-display text-2xl">Rewards</h2>
          <RewardsShelf board={b} viewer={viewer} />
        </section>
      )}
    </div>
  );
}
