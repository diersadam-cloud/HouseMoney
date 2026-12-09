"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { createUserClient } from "@/lib/supabase/server";
import { getContext } from "@/lib/session";

type Result<T = object> = { error?: string } & Partial<T>;
const friendly = (m: string) => (/row-level|permission denied|^Not allowed$/i.test(m) ? "You don't have permission to do that." : m);
const uuid = z.uuid();
const refresh = () => { revalidatePath("/house"); revalidatePath("/home"); revalidatePath("/display"); };
const opt = (max: number) => z.string().trim().max(max).nullable().default(null).transform((s) => s || null);

const taskSchema = z.object({
  title: z.string().trim().min(1, "Name the job").max(100),
  notes: opt(2000),
  area: opt(40),
  intervalDays: z.coerce.number().int().min(1).max(3650).nullable(),
  nextDue: z.iso.date(),
  remindDaysBefore: z.coerce.number().int().min(0).max(60),
  assigneeMemberId: z.uuid().nullable(),
});

export async function saveTask(taskId: string | null, input: unknown): Promise<Result<{ id: string }>> {
  const ctx = await getContext();
  if (!ctx?.can("home", taskId ? "edit" : "create")) return { error: "You don't have permission to change house jobs." };
  const v = taskSchema.safeParse(input);
  if (!v.success) return { error: v.error.issues[0]?.message ?? "Check the job." };
  const row = { title: v.data.title, notes: v.data.notes, area: v.data.area, interval_days: v.data.intervalDays, next_due: v.data.nextDue, remind_days_before: v.data.remindDaysBefore, assignee_member_id: v.data.assigneeMemberId };
  const supabase = await createUserClient();
  if (taskId) {
    if (!uuid.safeParse(taskId).success) return { error: "Invalid job." };
    const { data, error } = await supabase.from("maintenance_tasks").update({ ...row, active: true }).eq("id", taskId).select("id");
    if (error) return { error: friendly(error.message) };
    if (!data.length) return { error: "Job not found." };
    refresh();
    return { id: taskId };
  }
  const { data, error } = await supabase.from("maintenance_tasks").insert({ household_id: ctx.household.id, ...row }).select("id").single();
  if (error) return { error: friendly(error.message) };
  refresh();
  return { id: data.id };
}

export async function completeTask(taskId: string, input: unknown): Promise<Result<{ next: string | null }>> {
  const v = z.object({ doneOn: z.iso.date().nullable().default(null), notes: opt(1000), cost: z.coerce.number().min(0).max(1_000_000).nullable().default(null) }).safeParse(input);
  if (!uuid.safeParse(taskId).success || !v.success) return { error: "Check the details." };
  const supabase = await createUserClient();
  const { data, error } = await supabase.rpc("complete_maintenance", { p_task_id: taskId, p_done_on: v.data.doneOn ?? undefined, p_notes: v.data.notes ?? undefined, p_cost_cents: v.data.cost == null ? undefined : Math.round(v.data.cost * 100) });
  if (error) return { error: friendly(error.message) };
  refresh();
  return { next: (data as string | null) ?? null };
}

export async function setTaskActive(taskId: string, active: boolean): Promise<Result> {
  if (!uuid.safeParse(taskId).success) return { error: "Invalid job." };
  const supabase = await createUserClient();
  const { data, error } = await supabase.from("maintenance_tasks").update({ active }).eq("id", taskId).select("id");
  if (error) return { error: friendly(error.message) };
  if (!data.length) return { error: "You can't change this job." };
  refresh();
  return {};
}

export async function deleteTask(taskId: string): Promise<Result> {
  if (!uuid.safeParse(taskId).success) return { error: "Invalid job." };
  const supabase = await createUserClient();
  const { data, error } = await supabase.from("maintenance_tasks").delete().eq("id", taskId).select("id");
  if (error) return { error: friendly(error.message) };
  if (!data.length) return { error: "You can't delete this job." };
  refresh();
  return {};
}
