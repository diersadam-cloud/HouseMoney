import Link from "next/link";
import { Settings2, Star } from "lucide-react";
import { requirePermission } from "@/lib/session";
import { loadChoreBoard } from "@/lib/chores/data";
import { PageHeader } from "@/components/shell/page-header";
import { Card } from "@/components/ui/card";
import { MemberAvatar } from "@/components/ui/avatar";
import { buttonVariants } from "@/components/ui/button";
import { Approvals, RewardsShelf, TodayBoard } from "@/components/chores/board";
import { RoutinesBoard } from "@/components/chores/routines";
import { AllowancePanel } from "@/components/chores/allowance";

export const metadata = { title: "Chores" };

export default async function ChoresPage() {
  const ctx = await requirePermission("chores", "view");
  const board = await loadChoreBoard(ctx);
  const viewer = { memberId: ctx.member?.id ?? null, deviceId: ctx.deviceId, canEdit: ctx.can("chores", "edit"), canManage: ctx.can("chores", "manage") };
  return (
    <>
      <PageHeader title="Chores" subtitle="Today's jobs, points and rewards."
        actions={ctx.can("chores", "create") ? <Link href="/chores/manage" className={buttonVariants({ variant: "secondary" })}><Settings2 className="h-4 w-4" />Manage chores &amp; rewards</Link> : undefined} />
      <Card className="p-5 sm:p-6">
        <h2 className="mb-4 font-display text-xl">Today</h2>
        <TodayBoard board={board} viewer={viewer} />
      </Card>
      {board.routines.some((r) => r.dueToday) && (
        <Card className="mt-6 p-5 sm:p-6">
          <h2 className="mb-4 font-display text-xl">Routines</h2>
          <RoutinesBoard board={board} viewer={viewer} />
        </Card>
      )}
      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        {viewer.canManage && (
          <Card className="p-5 sm:p-6 lg:col-span-1">
            <h2 className="mb-3 font-display text-xl">Waiting for approval</h2>
            <Approvals board={board} />
          </Card>
        )}
        <Card className="p-5 sm:p-6">
          <h2 className="mb-3 font-display text-xl">Points</h2>
          <ul className="space-y-2" data-testid="points">
            {[...board.people].sort((a, b) => b.balance - a.balance).map((p) => (
              <li key={p.id} className="flex items-center gap-3">
                <MemberAvatar name={p.name} color={p.color} emoji={p.emoji} size="sm" />
                <span className="flex-1 font-semibold">{p.name}{p.streak > 1 && <span className="ml-2 text-sm font-normal text-muted">🔥 {p.streak} days in a row</span>}</span>
                <span className="font-display text-lg"><Star className="mr-1 inline h-4 w-4 text-warm" />{p.balance}</span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-muted">Points to spend: approved chores, routines and bonuses, minus rewards, penalties and conversions.</p>
        </Card>
        <Card className={viewer.canManage ? "p-5 sm:p-6" : "p-5 sm:p-6 lg:col-span-2"}>
          <h2 className="mb-3 font-display text-xl">Rewards</h2>
          <RewardsShelf board={board} viewer={viewer} />
        </Card>
      </div>
      <Card className="mt-6 p-5 sm:p-6">
        <h2 className="mb-1 font-display text-xl">Allowance &amp; screen time</h2>
        <p className="mb-4 text-sm text-muted">Turn points into pocket money or screen minutes, and keep track of what has been paid out or used.</p>
        <AllowancePanel board={board} canManage={viewer.canManage} />
      </Card>
    </>
  );
}
