import "server-only";
import type { AppContext } from "@/lib/session";
import { createUserClient } from "@/lib/supabase/server";
import { choreDueOn, type ChoreFrequency } from "./schedule";

export interface BoardChore {
  id: string; title: string; emoji: string | null; points: number; assigneeId: string | null; requiresApproval: boolean;
  frequency: ChoreFrequency; weekdays: number[]; startDate: string; description: string | null; active: boolean;
  /** Today's live completion, if any. */
  done: { id: string; status: "pending" | "approved"; memberId: string; markedByDevice: string | null } | null;
}
export interface ChoreBoard {
  today: string;
  dueToday: BoardChore[];
  all: BoardChore[];
  people: { id: string; name: string; color: string; emoji: string | null; balance: number; earned: number }[];
  pending: { id: string; choreTitle: string; memberId: string; date: string; points: number }[];
  rewards: { id: string; title: string; emoji: string | null; cost: number; active: boolean }[];
  redemptions: { id: string; rewardTitle: string; memberId: string; cost: number; status: string; requestedAt: string }[];
}

const todayIn = (tz: string) => new Intl.DateTimeFormat("sv-SE", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

export async function loadChoreBoard(ctx: AppContext): Promise<ChoreBoard> {
  const supabase = await createUserClient();
  const hh = ctx.household.id;
  const today = todayIn(ctx.household.timezone);
  const [{ data: chores }, { data: comps }, { data: points }, { data: rewards }, { data: reds }] = await Promise.all([
    supabase.from("chores").select("id,title,emoji,points,assignee_member_id,requires_approval,frequency,weekdays,start_date,description,active").eq("household_id", hh).order("position").order("created_at"),
    supabase.from("chore_completions").select("id,chore_id,member_id,occurrence_date,status,points,marked_by_device").eq("household_id", hh).neq("status", "rejected")
      .or(`occurrence_date.eq.${today},status.eq.pending`).limit(500),
    supabase.rpc("chore_points", { p_household_id: hh }),
    supabase.from("rewards").select("id,title,emoji,cost,active").eq("household_id", hh).order("cost"),
    supabase.from("reward_redemptions").select("id,reward_id,member_id,cost,status,requested_at").eq("household_id", hh).order("requested_at", { ascending: false }).limit(30),
  ]);
  const byId = new Map((chores ?? []).map((c) => [c.id, c]));
  const all: BoardChore[] = (chores ?? []).map((c) => {
    const x = (comps ?? []).find((p) => p.chore_id === c.id && p.occurrence_date === today);
    return {
      id: c.id, title: c.title, emoji: c.emoji, points: c.points, assigneeId: c.assignee_member_id, requiresApproval: c.requires_approval,
      frequency: c.frequency as ChoreFrequency, weekdays: c.weekdays, startDate: c.start_date, description: c.description, active: c.active,
      done: x ? { id: x.id, status: x.status as "pending" | "approved", memberId: x.member_id, markedByDevice: x.marked_by_device } : null,
    };
  });
  const pts = new Map((points ?? []).map((p) => [p.member_id, p]));
  const rewardName = new Map((rewards ?? []).map((r) => [r.id, r.title]));
  return {
    today,
    all,
    dueToday: all.filter((c) => c.active && choreDueOn({ frequency: c.frequency, weekdays: c.weekdays, start_date: c.startDate }, today)),
    people: ctx.members.filter((m) => m.kind === "person" && m.is_active && m.role !== "display")
      .map((m) => ({ id: m.id, name: m.display_name, color: m.color, emoji: m.avatar_emoji, balance: Number(pts.get(m.id)?.balance ?? 0), earned: Number(pts.get(m.id)?.earned ?? 0) })),
    pending: (comps ?? []).filter((p) => p.status === "pending")
      .map((p) => ({ id: p.id, choreTitle: byId.get(p.chore_id)?.title ?? "Chore", memberId: p.member_id, date: p.occurrence_date, points: p.points })),
    rewards: rewards ?? [],
    redemptions: (reds ?? []).map((r) => ({ id: r.id, rewardTitle: rewardName.get(r.reward_id) ?? "Reward", memberId: r.member_id, cost: r.cost, status: r.status, requestedAt: r.requested_at })),
  };
}
