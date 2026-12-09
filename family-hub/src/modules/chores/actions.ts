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
