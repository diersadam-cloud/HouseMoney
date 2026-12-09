"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { createUserClient } from "@/lib/supabase/server";
import { getContext } from "@/lib/session";

type Result<T = object> = { error?: string } & Partial<T>;
const friendly = (m: string) => (/row-level|permission denied|^Not allowed$/i.test(m) ? "You don't have permission to do that." : m);
const uuid = z.uuid();
const refresh = () => { revalidatePath("/meals"); revalidatePath("/meals/recipes"); revalidatePath("/home"); revalidatePath("/display"); };
const opt = (max: number) => z.string().trim().max(max).nullable().default(null).transform((s) => s || null);

const recipeSchema = z.object({
  title: z.string().trim().min(1, "Name the recipe").max(100),
  notes: opt(4000),
  servings: z.coerce.number().int().min(1).max(100).nullable().default(null),
  sourceUrl: z.string().trim().max(500).nullable().default(null).transform((s) => s || null)
    .refine((s) => !s || /^https?:\/\//i.test(s), "The link must start with http:// or https://"),
  ingredients: z.array(z.object({ name: z.string().trim().min(1).max(100), quantity: opt(40), category: opt(40) })).max(100),
});

export async function saveRecipe(recipeId: string | null, input: unknown): Promise<Result<{ id: string }>> {
  const ctx = await getContext();
  if (!ctx?.can("meals", recipeId ? "edit" : "create")) return { error: "You don't have permission to change recipes." };
  const v = recipeSchema.safeParse(input);
  if (!v.success) return { error: v.error.issues[0]?.message ?? "Check the recipe." };
  if (recipeId && !uuid.safeParse(recipeId).success) return { error: "Invalid recipe." };
  const supabase = await createUserClient();
  const row = { title: v.data.title, notes: v.data.notes, servings: v.data.servings, source_url: v.data.sourceUrl };
  let id = recipeId;
  if (id) {
    const { data, error } = await supabase.from("recipes").update(row).eq("id", id).select("id");
    if (error) return { error: friendly(error.message) };
    if (!data.length) return { error: "Recipe not found." };
    // Replace the ingredient list (it's edited as a whole in the form).
    const del = await supabase.from("recipe_ingredients").delete().eq("recipe_id", id);
    if (del.error) return { error: friendly(del.error.message) };
  } else {
    const { data, error } = await supabase.from("recipes").insert({ household_id: ctx.household.id, ...row }).select("id").single();
    if (error) return { error: friendly(error.message) };
    id = data.id;
  }
  if (v.data.ingredients.length) {
    const { error } = await supabase.from("recipe_ingredients").insert(
      v.data.ingredients.map((i, position) => ({ recipe_id: id!, household_id: ctx.household.id, name: i.name, quantity: i.quantity, category: i.category, position })),
      { defaultToNull: false });
    if (error) return { error: friendly(error.message) };
  }
  refresh();
  return { id: id! };
}

export async function deleteRecipe(recipeId: string): Promise<Result> {
  if (!uuid.safeParse(recipeId).success) return { error: "Invalid recipe." };
  const supabase = await createUserClient();
  const { data, error } = await supabase.from("recipes").delete().eq("id", recipeId).select("id");
  if (error) return { error: friendly(error.message) };
  if (!data.length) return { error: "You can't delete this recipe." };
  refresh();
  return {};
}

const entrySchema = z.object({
  date: z.iso.date(),
  slot: z.enum(["breakfast", "lunch", "dinner", "snack"]),
  recipeId: z.uuid().nullable(),
  title: opt(100),
  notes: opt(500),
}).refine((v) => v.recipeId || v.title, { message: "Pick a recipe or type what's for this meal", path: ["title"] });

export async function saveMeal(entryId: string | null, input: unknown): Promise<Result> {
  const ctx = await getContext();
  if (!ctx?.can("meals", entryId ? "edit" : "create")) return { error: "You don't have permission to plan meals." };
  const v = entrySchema.safeParse(input);
  if (!v.success) return { error: v.error.issues[0]?.message ?? "Check the meal." };
  const supabase = await createUserClient();
  const row = { date: v.data.date, slot: v.data.slot, recipe_id: v.data.recipeId, title: v.data.recipeId ? null : v.data.title, notes: v.data.notes };
  const { error } = entryId
    ? await supabase.from("meal_plan_entries").update(row).eq("id", entryId)
    : await supabase.from("meal_plan_entries").insert({ household_id: ctx.household.id, ...row });
  if (error) return { error: friendly(error.message) };
  refresh();
  return {};
}

export async function deleteMeal(entryId: string): Promise<Result> {
  if (!uuid.safeParse(entryId).success) return { error: "Invalid meal." };
  const supabase = await createUserClient();
  const { data, error } = await supabase.from("meal_plan_entries").delete().eq("id", entryId).select("id");
  if (error) return { error: friendly(error.message) };
  if (!data.length) return { error: "You can't remove this meal." };
  refresh();
  return {};
}

export async function addPlanToList(from: string, to: string, listId: string): Promise<Result<{ added: number }>> {
  const ctx = await getContext();
  if (!ctx) return { error: "Sign in first." };
  if (!z.iso.date().safeParse(from).success || !z.iso.date().safeParse(to).success || !uuid.safeParse(listId).success) return { error: "Invalid request." };
  const supabase = await createUserClient();
  const { data, error } = await supabase.rpc("add_meal_plan_to_list", { p_household_id: ctx.household.id, p_from: from, p_to: to, p_list_id: listId });
  if (error) return { error: friendly(error.message) };
  revalidatePath("/lists");
  revalidatePath(`/lists/${listId}`);
  refresh();
  return { added: data ?? 0 };
}

// ---------------------------------------------------------------------------
// Pantry
// ---------------------------------------------------------------------------
const pantrySchema = z.object({
  name: z.string().trim().min(1, "Name the item").max(100),
  quantity: opt(40),
  category: opt(40),
  location: z.enum(["pantry", "fridge", "freezer", "other"]),
});

export async function savePantryItem(id: string | null, input: unknown): Promise<Result> {
  const ctx = await getContext();
  if (!ctx?.can("meals", "edit")) return { error: "You don't have permission to change the pantry." };
  const v = pantrySchema.safeParse(input);
  if (!v.success) return { error: v.error.issues[0]?.message ?? "Check the item." };
  const supabase = await createUserClient();
  const { error } = id
    ? await supabase.from("pantry_items").update(v.data).eq("id", id)
    : await supabase.from("pantry_items").insert({ household_id: ctx.household.id, ...v.data });
  if (error) return { error: /duplicate|unique/i.test(error.message) ? "That's already in the pantry." : friendly(error.message) };
  revalidatePath("/meals/pantry");
  return {};
}

export async function deletePantryItem(id: string): Promise<Result> {
  if (!uuid.safeParse(id).success) return { error: "Invalid item." };
  const supabase = await createUserClient();
  const { error } = await supabase.from("pantry_items").delete().eq("id", id);
  if (error) return { error: friendly(error.message) };
  revalidatePath("/meals/pantry");
  return {};
}

/** Marks an item as running low and puts it on the chosen grocery list. */
export async function runningLow(name: string, listId: string): Promise<Result<{ added: number }>> {
  const ctx = await getContext();
  if (!ctx || !uuid.safeParse(listId).success || !name.trim()) return { error: "Invalid request." };
  const supabase = await createUserClient();
  const { data, error } = await supabase.rpc("add_to_grocery_list", { p_household_id: ctx.household.id, p_list_id: listId, p_names: [name], p_mark_low: true });
  if (error) return { error: friendly(error.message) };
  revalidatePath("/meals/pantry");
  revalidatePath(`/lists/${listId}`);
  return { added: data ?? 0 };
}

export async function addNamesToList(names: string[], listId: string): Promise<Result<{ added: number }>> {
  const ctx = await getContext();
  if (!ctx || !uuid.safeParse(listId).success || !names.length || names.length > 100) return { error: "Invalid request." };
  const supabase = await createUserClient();
  const { data, error } = await supabase.rpc("add_to_grocery_list", { p_household_id: ctx.household.id, p_list_id: listId, p_names: names });
  if (error) return { error: friendly(error.message) };
  revalidatePath(`/lists/${listId}`);
  return { added: data ?? 0 };
}
