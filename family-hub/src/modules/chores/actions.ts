"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { createUserClient } from "@/lib/supabase/server";
import { getContext } from "@/lib/session";

type Result<T = object> = { error?: string } & Partial<T>;
const friendly = (m: string) => (/row-level|permission denied|^Not allowed$/i.test(m) ? "You don't have permission to do that." : m);
const uuid = z.uuid();
const refresh = () => { revalidatePath("/chores"); revalidatePath("/chores/manage"); revalidatePath("/home"); revalidatePath("/display"); };

const choreSchema = z.object({
  title: z.string().trim().min(1, "Give the chore a name").max(80),
  description: z.string().trim().max(500).nullable().default(null),
  emoji: z.string().trim().max(8).nullable().default(null),
  points: z.coerce.number().int().min(0).max(1000),
  assigneeMemberId: z.uuid().nullable(),
  frequency: z.enum(["once", "daily", "weekly", "monthly"]),
  weekdays: z.array(z.number().int().min(0).max(6)).max(7).default([]),
  startDate: z.iso.date(),
  requiresApproval: z.boolean(),
}).refine((v) => v.frequency !== "weekly" || v.weekdays.length > 0, { message: "Choose at least one day", path: ["weekdays"] });

const toRow = (v: z.infer<typeof choreSchema>) => ({
  title: v.title, description: v.description || null, emoji: v.emoji || null, points: v.points, assignee_member_id: v.assigneeMemberId,
  frequency: v.frequency, weekdays: v.frequency === "weekly" ? [...new Set(v.weekdays)].sort() : [], start_date: v.startDate, requires_approval: v.requiresApproval,
});

export async function saveChore(choreId: string | null, input: unknown): Promise<Result<{ id: string }>> {
  const ctx = await getContext();
  if (!ctx?.can("chores", "create")) return { error: "You don't have permission to change chores." };
  const v = choreSchema.safeParse(input);
  if (!v.success) return { error: v.error.issues[0]?.message ?? "Check the chore." };
  const supabase = await createUserClient();
  if (choreId) {
    if (!uuid.safeParse(choreId).success) return { error: "Invalid chore." };
    const { data, error } = await supabase.from("chores").update(toRow(v.data)).eq("id", choreId).select("id");
    if (error) return { error: friendly(error.message) };
    if (!data.length) return { error: "Chore not found." };
    refresh();
    return { id: choreId };
  }
  const { data, error } = await supabase.from("chores").insert({ household_id: ctx.household.id, ...toRow(v.data) }).select("id").single();
  if (error) return { error: friendly(error.message) };
  refresh();
  return { id: data.id };
}

export async function setChoreActive(choreId: string, active: boolean): Promise<Result> {
  if (!uuid.safeParse(choreId).success) return { error: "Invalid chore." };
  const supabase = await createUserClient();
  const { data, error } = await supabase.from("chores").update({ active }).eq("id", choreId).select("id");
  if (error) return { error: friendly(error.message) };
  if (!data.length) return { error: "You can't change this chore." };
  refresh();
  return {};
}

/** Deleting a chore also deletes its history (and the points it earned). The UI confirms first. */
export async function deleteChore(choreId: string): Promise<Result> {
  if (!uuid.safeParse(choreId).success) return { error: "Invalid chore." };
  const supabase = await createUserClient();
  const { data, error } = await supabase.from("chores").delete().eq("id", choreId).select("id");
  if (error) return { error: friendly(error.message) };
  if (!data.length) return { error: "You can't delete this chore." };
  refresh();
  return {};
}

export async function completeChore(choreId: string, memberId: string | null = null, date: string | null = null): Promise<Result> {
  if (!uuid.safeParse(choreId).success || (memberId && !uuid.safeParse(memberId).success) || (date && !z.iso.date().safeParse(date).success)) return { error: "Invalid request." };
  const supabase = await createUserClient();
  const { error } = await supabase.rpc("complete_chore", { p_chore_id: choreId, p_member_id: memberId ?? undefined, p_date: date ?? undefined });
  if (error) return { error: friendly(error.message) };
  refresh();
  return {};
}

export async function undoCompletion(completionId: string): Promise<Result> {
  if (!uuid.safeParse(completionId).success) return { error: "Invalid request." };
  const supabase = await createUserClient();
  const { error } = await supabase.rpc("undo_chore_completion", { p_completion_id: completionId });
  if (error) return { error: friendly(error.message) };
  refresh();
  return {};
}

export async function reviewCompletion(completionId: string, approve: boolean): Promise<Result> {
  if (!uuid.safeParse(completionId).success) return { error: "Invalid request." };
  const supabase = await createUserClient();
  const { error } = await supabase.rpc("review_chore_completion", { p_completion_id: completionId, p_approve: approve });
  if (error) return { error: friendly(error.message) };
  refresh();
  return {};
}

const rewardSchema = z.object({
  title: z.string().trim().min(1, "Name the reward").max(80),
  emoji: z.string().trim().max(8).nullable().default(null),
  cost: z.coerce.number().int().min(1, "Cost must be at least 1 point").max(100000),
});

export async function saveReward(rewardId: string | null, input: unknown): Promise<Result> {
  const ctx = await getContext();
  if (!ctx?.can("chores", "manage")) return { error: "You don't have permission to change rewards." };
  const v = rewardSchema.safeParse(input);
  if (!v.success) return { error: v.error.issues[0]?.message ?? "Check the reward." };
  const supabase = await createUserClient();
  const row = { title: v.data.title, emoji: v.data.emoji || null, cost: v.data.cost };
  const { error } = rewardId
    ? await supabase.from("rewards").update(row).eq("id", rewardId)
    : await supabase.from("rewards").insert({ household_id: ctx.household.id, ...row });
  if (error) return { error: friendly(error.message) };
  refresh();
  return {};
}

/** Rewards are retired rather than deleted so past redemptions keep their name. */
export async function setRewardActive(rewardId: string, active: boolean): Promise<Result> {
  if (!uuid.safeParse(rewardId).success) return { error: "Invalid reward." };
  const supabase = await createUserClient();
  const { data, error } = await supabase.from("rewards").update({ active }).eq("id", rewardId).select("id");
  if (error) return { error: friendly(error.message) };
  if (!data.length) return { error: "You can't change this reward." };
  refresh();
  return {};
}

export async function requestReward(rewardId: string, memberId: string | null = null): Promise<Result> {
  if (!uuid.safeParse(rewardId).success || (memberId && !uuid.safeParse(memberId).success)) return { error: "Invalid request." };
  const supabase = await createUserClient();
  const { error } = await supabase.rpc("request_reward", { p_reward_id: rewardId, p_member_id: memberId ?? undefined });
  if (error) return { error: friendly(error.message) };
  refresh();
  return {};
}

export async function reviewRedemption(redemptionId: string, approve: boolean): Promise<Result> {
  if (!uuid.safeParse(redemptionId).success) return { error: "Invalid request." };
  const supabase = await createUserClient();
  const { error } = await supabase.rpc("review_reward_redemption", { p_redemption_id: redemptionId, p_approve: approve });
  if (error) return { error: friendly(error.message) };
  refresh();
  return {};
}

const routineSchema = z.object({
  title: z.string().trim().min(1, "Name the routine").max(60),
  emoji: z.string().trim().max(8).nullable().default(null),
  memberId: z.uuid({ message: "Choose who the routine is for" }),
  timeOfDay: z.enum(["morning", "afternoon", "evening", "any"]),
  weekdays: z.array(z.number().int().min(0).max(6)).min(1, "Choose at least one day").max(7),
  bonusPoints: z.coerce.number().int().min(0).max(1000),
  steps: z.array(z.object({ title: z.string().trim().min(1).max(80), emoji: z.string().trim().max(8).nullable().default(null) })).min(1, "Add at least one step").max(20),
});

/** Saves a routine and replaces its steps. Ticks for today on changed steps are cleared with them. */
export async function saveRoutine(routineId: string | null, input: unknown): Promise<Result<{ id: string }>> {
  const ctx = await getContext();
  if (!ctx?.can("chores", "create")) return { error: "You don't have permission to change routines." };
  const v = routineSchema.safeParse(input);
  if (!v.success) return { error: v.error.issues[0]?.message ?? "Check the routine." };
  if (routineId && !uuid.safeParse(routineId).success) return { error: "Invalid routine." };
  const supabase = await createUserClient();
  const row = { member_id: v.data.memberId, title: v.data.title, emoji: v.data.emoji || null, time_of_day: v.data.timeOfDay, weekdays: [...new Set(v.data.weekdays)].sort(), bonus_points: v.data.bonusPoints };
  let id = routineId;
  if (id) {
    const { data, error } = await supabase.from("routines").update(row).eq("id", id).select("id");
    if (error) return { error: friendly(error.message) };
    if (!data.length) return { error: "Routine not found." };
    const { data: existing } = await supabase.from("routine_steps").select("id,title,emoji,position").eq("routine_id", id).order("position");
    // Keep unchanged steps (and today's ticks); replace the rest.
    const same = (existing ?? []).length === v.data.steps.length && (existing ?? []).every((s, i) => s.title === v.data.steps[i]!.title && (s.emoji ?? null) === (v.data.steps[i]!.emoji || null));
    if (same) { refresh(); return { id }; }
    const del = await supabase.from("routine_steps").delete().eq("routine_id", id);
    if (del.error) return { error: friendly(del.error.message) };
  } else {
    const { data, error } = await supabase.from("routines").insert({ household_id: ctx.household.id, ...row }).select("id").single();
    if (error) return { error: friendly(error.message) };
    id = data.id;
  }
  const { error } = await supabase.from("routine_steps").insert(
    v.data.steps.map((s, position) => ({ routine_id: id!, household_id: ctx.household.id, title: s.title, emoji: s.emoji || null, position })), { defaultToNull: false });
  if (error) return { error: friendly(error.message) };
  refresh();
  return { id: id! };
}

export async function setRoutineActive(routineId: string, active: boolean): Promise<Result> {
  if (!uuid.safeParse(routineId).success) return { error: "Invalid routine." };
  const supabase = await createUserClient();
  const { data, error } = await supabase.from("routines").update({ active }).eq("id", routineId).select("id");
  if (error) return { error: friendly(error.message) };
  if (!data.length) return { error: "You can't change this routine." };
  refresh();
  return {};
}

export async function deleteRoutine(routineId: string): Promise<Result> {
  if (!uuid.safeParse(routineId).success) return { error: "Invalid routine." };
  const supabase = await createUserClient();
  const { data, error } = await supabase.from("routines").delete().eq("id", routineId).select("id");
  if (error) return { error: friendly(error.message) };
  if (!data.length) return { error: "You can't delete this routine." };
  refresh();
  return {};
}

export async function checkStep(stepId: string, checked: boolean): Promise<Result<{ completed: boolean }>> {
  if (!uuid.safeParse(stepId).success) return { error: "Invalid step." };
  const supabase = await createUserClient();
  const { data, error } = await supabase.rpc("check_routine_step", { p_step_id: stepId, p_checked: checked });
  if (error) return { error: friendly(error.message) };
  refresh();
  return { completed: Boolean(data) };
}

const rateSchema = z.object({
  moneyPerPoint: z.union([z.literal(""), z.coerce.number().min(0).max(1000)]).transform((v) => (v === "" ? null : v)),
  minutesPerPoint: z.union([z.literal(""), z.coerce.number().min(0).max(1440)]).transform((v) => (v === "" ? null : v)),
});

/** Conversion rates: how much money / how many screen-time minutes one point is worth. Empty turns that conversion off. */
export async function saveAllowanceRates(input: unknown): Promise<Result> {
  const ctx = await getContext();
  if (!ctx?.can("chores", "manage")) return { error: "You don't have permission to change allowance rates." };
  const v = rateSchema.safeParse(input);
  if (!v.success) return { error: "Rates must be numbers (money up to 1000 per point, minutes up to 1440)." };
  const supabase = await createUserClient();
  const { error } = await supabase.from("allowance_settings")
    .upsert({ household_id: ctx.household.id, money_per_point: v.data.moneyPerPoint, minutes_per_point: v.data.minutesPerPoint });
  if (error) return { error: friendly(error.message) };
  refresh();
  return {};
}

export async function adjustPoints(memberId: string, points: number, reason: string): Promise<Result> {
  const p = z.object({ memberId: uuid, points: z.number().int().min(-100000).max(100000).refine((n) => n !== 0, "Enter a number of points"), reason: z.string().trim().min(1, "Give a reason").max(200) })
    .safeParse({ memberId, points, reason });
  if (!p.success) return { error: p.error.issues[0]?.message ?? "Check the adjustment." };
  const supabase = await createUserClient();
  const { error } = await supabase.rpc("adjust_points", { p_member_id: memberId, p_points: points, p_reason: p.data.reason });
  if (error) return { error: friendly(error.message) };
  refresh();
  return {};
}

const kindSchema = z.enum(["money", "screen_time"]);

export async function convertPoints(memberId: string, points: number, kind: string): Promise<Result<{ amount: number }>> {
  const p = z.object({ memberId: uuid, points: z.number().int().min(1, "Convert at least 1 point").max(100000), kind: kindSchema }).safeParse({ memberId, points, kind });
  if (!p.success) return { error: p.error.issues[0]?.message ?? "Check the conversion." };
  const supabase = await createUserClient();
  const { data, error } = await supabase.rpc("convert_points", { p_member_id: memberId, p_points: points, p_kind: p.data.kind });
  if (error) return { error: friendly(error.message) };
  refresh();
  return { amount: Number(data) };
}

/** Records money paid out / screen time used (negative) or added directly (positive). */
export async function recordAllowance(memberId: string, kind: string, amount: number, note: string): Promise<Result> {
  const p = z.object({ memberId: uuid, kind: kindSchema, amount: z.number().finite().refine((n) => n !== 0 && Math.abs(n) <= 1000000, "Enter an amount"), note: z.string().trim().max(200) })
    .safeParse({ memberId, kind, amount, note });
  if (!p.success) return { error: p.error.issues[0]?.message ?? "Check the entry." };
  const supabase = await createUserClient();
  const { error } = await supabase.rpc("record_allowance", { p_member_id: memberId, p_kind: p.data.kind, p_amount: Math.round(amount * 100) / 100, p_note: p.data.note });
  if (error) return { error: friendly(error.message) };
  refresh();
  return {};
}
