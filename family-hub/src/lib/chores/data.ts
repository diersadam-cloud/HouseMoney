import "server-only";
import type { AppContext } from "@/lib/session";
import { createUserClient } from "@/lib/supabase/server";
import { choreDueOn, type ChoreFrequency } from "./schedule";
import { parseHouseholdSettings } from "@/lib/settings";
import { formatMoney } from "@/lib/format";

export interface BoardChore {
  id: string; title: string; emoji: string | null; points: number; assigneeId: string | null; requiresApproval: boolean;
  frequency: ChoreFrequency; weekdays: number[]; startDate: string; description: string | null; active: boolean;
  /** Today's live completion, if any. */
  done: { id: string; status: "pending" | "approved"; memberId: string; markedByDevice: string | null } | null;
}
export interface BoardRoutine {
  id: string; title: string; emoji: string | null; memberId: string; timeOfDay: string; weekdays: number[]; bonusPoints: number; active: boolean;
  steps: { id: string; title: string; emoji: string | null; checked: boolean }[];
  completed: boolean; dueToday: boolean;
}
export interface ChoreBoard {
  today: string;
  routines: BoardRoutine[];
  dueToday: BoardChore[];
  all: BoardChore[];
  people: { id: string; name: string; color: string; emoji: string | null; balance: number; earned: number; streak: number; bestStreak: number; money: number; minutes: number }[];
  pending: { id: string; choreTitle: string; memberId: string; date: string; points: number }[];
  rewards: { id: string; title: string; emoji: string | null; cost: number; active: boolean }[];
  redemptions: { id: string; rewardTitle: string; memberId: string; cost: number; status: string; requestedAt: string }[];
  allowance: { currency: string; moneyPerPoint: number | null; minutesPerPoint: number | null };
  /** Recent ledger entries and point adjustments, newest first (managers see the whole household; others what RLS allows). */
  history: { id: string; memberId: string; at: string; text: string }[];
}

const todayIn = (tz: string) => new Intl.DateTimeFormat("sv-SE", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

export async function loadChoreBoard(ctx: AppContext): Promise<ChoreBoard> {
  const supabase = await createUserClient();
  const hh = ctx.household.id;
  const today = todayIn(ctx.household.timezone);
  const [{ data: chores }, { data: comps }, { data: points }, { data: rewards }, { data: reds }, { data: routines }, { data: checks }, { data: rdone }, { data: streaks }] = await Promise.all([
    supabase.from("chores").select("id,title,emoji,points,assignee_member_id,requires_approval,frequency,weekdays,start_date,description,active").eq("household_id", hh).order("position").order("created_at"),
    supabase.from("chore_completions").select("id,chore_id,member_id,occurrence_date,status,points,marked_by_device").eq("household_id", hh).neq("status", "rejected")
      .or(`occurrence_date.eq.${today},status.eq.pending`).limit(500),
    supabase.rpc("chore_points", { p_household_id: hh }),
    supabase.from("rewards").select("id,title,emoji,cost,active").eq("household_id", hh).order("cost"),
    supabase.from("reward_redemptions").select("id,reward_id,member_id,cost,status,requested_at").eq("household_id", hh).order("requested_at", { ascending: false }).limit(30),
    supabase.from("routines").select("id,title,emoji,member_id,time_of_day,weekdays,bonus_points,active, routine_steps(id,title,emoji,position)").eq("household_id", hh).order("position").order("created_at"),
    supabase.from("routine_step_checks").select("step_id").eq("household_id", hh).eq("date", today),
    supabase.from("routine_completions").select("routine_id").eq("household_id", hh).eq("date", today),
    supabase.rpc("chore_streaks", { p_household_id: hh }),
  ]);
  const [{ data: rates }, { data: ledger }, { data: adjustments }] = await Promise.all([
    supabase.from("allowance_settings").select("money_per_point,minutes_per_point").eq("household_id", hh).maybeSingle(),
    supabase.from("allowance_ledger").select("id,member_id,kind,amount,points,note,created_at").eq("household_id", hh).order("created_at", { ascending: false }).limit(1000),
    supabase.from("point_adjustments").select("id,member_id,kind,points,reason,created_at").eq("household_id", hh).neq("kind", "conversion").order("created_at", { ascending: false }).limit(50),
  ]);
  const currency = parseHouseholdSettings(ctx.household.settings).currency;
  const sum = (id: string, kind: string) => (ledger ?? []).filter((l) => l.member_id === id && l.kind === kind).reduce((t, l) => t + Number(l.amount), 0);
  const money = (n: number) => formatMoney(n, currency);
  const history = [
    ...(ledger ?? []).slice(0, 50).map((l) => ({ id: l.id, memberId: l.member_id, at: l.created_at,
      text: l.kind === "money"
        ? `${Number(l.amount) >= 0 ? "+" : "−"}${money(Math.abs(Number(l.amount)))}${l.note ? ` · ${l.note}` : ""}`
        : `${Number(l.amount) >= 0 ? "+" : "−"}${Math.abs(Number(l.amount))} min screen time${l.note ? ` · ${l.note}` : ""}` })),
    ...(adjustments ?? []).map((a) => ({ id: a.id, memberId: a.member_id, at: a.created_at, text: `${a.points > 0 ? "+" : "−"}${Math.abs(a.points)} points${a.reason ? ` · ${a.reason}` : ""}` })),
  ].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 40);
  const streakOf = new Map((streaks ?? []).map((s) => [s.member_id, s]));
  const checked = new Set((checks ?? []).map((c) => c.step_id));
  const finished = new Set((rdone ?? []).map((c) => c.routine_id));
  const dow = new Date(`${today}T12:00:00Z`).getUTCDay();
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
    routines: (routines ?? []).map((r) => ({
      id: r.id, title: r.title, emoji: r.emoji, memberId: r.member_id, timeOfDay: r.time_of_day, weekdays: r.weekdays, bonusPoints: r.bonus_points, active: r.active,
      steps: [...r.routine_steps].sort((a, b) => a.position - b.position).map((s) => ({ id: s.id, title: s.title, emoji: s.emoji, checked: checked.has(s.id) })),
      completed: finished.has(r.id), dueToday: r.active && r.weekdays.includes(dow),
    })),
    all,
    dueToday: all.filter((c) => c.active && choreDueOn({ frequency: c.frequency, weekdays: c.weekdays, start_date: c.startDate }, today)),
    people: ctx.members.filter((m) => m.kind === "person" && m.is_active && m.role !== "display")
      .map((m) => ({ id: m.id, name: m.display_name, color: m.color, emoji: m.avatar_emoji, balance: Number(pts.get(m.id)?.balance ?? 0), earned: Number(pts.get(m.id)?.earned ?? 0), streak: streakOf.get(m.id)?.current_streak ?? 0, bestStreak: streakOf.get(m.id)?.best_streak ?? 0, money: Math.round(sum(m.id, "money") * 100) / 100, minutes: sum(m.id, "screen_time") })),
    pending: (comps ?? []).filter((p) => p.status === "pending")
      .map((p) => ({ id: p.id, choreTitle: byId.get(p.chore_id)?.title ?? "Chore", memberId: p.member_id, date: p.occurrence_date, points: p.points })),
    rewards: rewards ?? [],
    redemptions: (reds ?? []).map((r) => ({ id: r.id, rewardTitle: rewardName.get(r.reward_id) ?? "Reward", memberId: r.member_id, cost: r.cost, status: r.status, requestedAt: r.requested_at })),
    allowance: { currency, moneyPerPoint: rates?.money_per_point == null ? null : Number(rates.money_per_point), minutesPerPoint: rates?.minutes_per_point == null ? null : Number(rates.minutes_per_point) },
    history,
  };
}
