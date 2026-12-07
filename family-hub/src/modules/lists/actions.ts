"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { createUserClient } from "@/lib/supabase/server";
import { getContext } from "@/lib/session";

type Result<T = object> = { error?: string } & Partial<T>;
const friendly = (m: string) => (/row-level|permission denied|Not allowed/i.test(m) ? "You don't have permission to do that." : m);
const id = z.uuid();
const done = (listId?: string) => { revalidatePath("/lists"); if (listId) revalidatePath(`/lists/${listId}`); revalidatePath("/home"); revalidatePath("/display"); };

const listSchema = z.object({
  name: z.string().trim().min(1, "Give the list a name").max(60),
  kind: z.enum(["todo", "grocery"]),
  visibility: z.enum(["household", "adults", "private"]),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).nullable().default(null),
});

export async function createList(input: unknown): Promise<Result<{ id: string }>> {
  const ctx = await getContext();
  if (!ctx?.can("lists", "create") || !ctx.member) return { error: "You don't have permission to create lists." };
  const v = listSchema.safeParse(input);
  if (!v.success) return { error: v.error.issues[0]?.message ?? "Check the list details." };
  const supabase = await createUserClient();
  const { data, error } = await supabase.from("lists").insert({ household_id: ctx.household.id, ...v.data }).select("id").single();
  if (error) return { error: friendly(error.message) };
  done();
  return { id: data.id };
}

export async function updateList(listId: string, input: unknown): Promise<Result> {
  const v = listSchema.safeParse(input);
  if (!id.safeParse(listId).success || !v.success) return { error: v.error?.issues[0]?.message ?? "Invalid list." };
  const supabase = await createUserClient();
  const { data, error } = await supabase.from("lists").update(v.data).eq("id", listId).select("id");
  if (error) return { error: friendly(error.message) };
  if (!data.length) return { error: "You can't change this list." };
  done(listId);
  return {};
}

export async function setListArchived(listId: string, archived: boolean): Promise<Result> {
  if (!id.safeParse(listId).success) return { error: "Invalid list." };
  const supabase = await createUserClient();
  const { data, error } = await supabase.from("lists").update({ archived_at: archived ? new Date().toISOString() : null }).eq("id", listId).select("id");
  if (error) return { error: friendly(error.message) };
  if (!data.length) return { error: "You can't change this list." };
  done(listId);
  return {};
}

/** Permanently deletes a list and its items. The UI asks for the list's name to confirm. */
export async function deleteList(listId: string, confirmName: string): Promise<Result> {
  if (!id.safeParse(listId).success) return { error: "Invalid list." };
  const supabase = await createUserClient();
  const { data: l } = await supabase.from("lists").select("name").eq("id", listId).maybeSingle();
  if (!l) return { error: "List not found." };
  if (confirmName.trim() !== l.name) return { error: "Type the list's name exactly to delete it." };
  const { data, error } = await supabase.from("lists").delete().eq("id", listId).select("id");
  if (error) return { error: friendly(error.message) };
  if (!data.length) return { error: "You can't delete this list." };
  done();
  return {};
}

const itemSchema = z.object({
  title: z.string().trim().min(1, "Type an item").max(200),
  quantity: z.string().trim().max(40).nullable().default(null),
  category: z.string().trim().max(40).nullable().default(null),
  notes: z.string().trim().max(1000).nullable().default(null),
  assigneeMemberId: z.uuid().nullable().default(null),
  dueDate: z.iso.date().nullable().default(null),
});
const blank = (s: string | null) => (s ? s : null);

export async function addItem(listId: string, input: unknown): Promise<Result<{ id: string }>> {
  const ctx = await getContext();
  if (!ctx) return { error: "Sign in first." };
  const v = itemSchema.safeParse(input);
  if (!id.safeParse(listId).success || !v.success) return { error: v.error?.issues[0]?.message ?? "Invalid item." };
  const supabase = await createUserClient();
  const { data, error } = await supabase.from("list_items").insert({
    list_id: listId, household_id: ctx.household.id, title: v.data.title, quantity: blank(v.data.quantity), category: blank(v.data.category), notes: blank(v.data.notes),
    assignee_member_id: v.data.assigneeMemberId, due_date: v.data.dueDate, position: Date.now() / 1000,
  }).select("id").single();
  if (error) return { error: friendly(error.message) };
  done(listId);
  return { id: data.id };
}

export async function updateItem(itemId: string, input: unknown): Promise<Result> {
  const v = itemSchema.safeParse(input);
  if (!id.safeParse(itemId).success || !v.success) return { error: v.error?.issues[0]?.message ?? "Invalid item." };
  const supabase = await createUserClient();
  const { data, error } = await supabase.from("list_items").update({
    title: v.data.title, quantity: blank(v.data.quantity), category: blank(v.data.category), notes: blank(v.data.notes),
    assignee_member_id: v.data.assigneeMemberId, due_date: v.data.dueDate,
  }).eq("id", itemId).select("list_id");
  if (error) return { error: friendly(error.message) };
  if (!data.length) return { error: "You can't change this item." };
  done(data[0]!.list_id);
  return {};
}

export async function toggleItem(itemId: string, isDone: boolean): Promise<Result> {
  if (!id.safeParse(itemId).success) return { error: "Invalid item." };
  const supabase = await createUserClient();
  const { data, error } = await supabase.from("list_items").update({ done_at: isDone ? new Date().toISOString() : null }).eq("id", itemId).select("list_id");
  if (error) return { error: friendly(error.message) };
  if (!data.length) return { error: "You can't change this item." };
  done(data[0]!.list_id);
  return {};
}

export async function deleteItem(itemId: string): Promise<Result> {
  if (!id.safeParse(itemId).success) return { error: "Invalid item." };
  const supabase = await createUserClient();
  const { data, error } = await supabase.from("list_items").delete().eq("id", itemId).select("list_id");
  if (error) return { error: friendly(error.message) };
  if (!data.length) return { error: "You can't remove this item." };
  done(data[0]!.list_id);
  return {};
}

/** Removes ticked-off items from a list (an explicit user action). */
export async function clearCompleted(listId: string): Promise<Result<{ removed: number }>> {
  if (!id.safeParse(listId).success) return { error: "Invalid list." };
  const supabase = await createUserClient();
  const { data, error } = await supabase.from("list_items").delete().eq("list_id", listId).not("done_at", "is", null).select("id");
  if (error) return { error: friendly(error.message) };
  done(listId);
  return { removed: data.length };
}
