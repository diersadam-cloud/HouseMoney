"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { createUserClient } from "@/lib/supabase/server";
import { getContext } from "@/lib/session";
import { WIDGETS, isWidgetType } from "@/lib/dashboard/registry";

const widgetSchema = z.object({
  id: z.string().max(60),
  type: z.string().refine(isWidgetType, "Unknown widget"),
  colSpan: z.number().int().min(1).max(12),
  rowSpan: z.number().int().min(1).max(8),
  settings: z.record(z.string(), z.unknown()).default({}),
});

/** Replaces a layout's widgets atomically-enough: upsert kept rows, insert new, delete removed. */
export async function saveLayout(layoutId: string, widgets: unknown): Promise<{ error?: string }> {
  const ctx = await getContext();
  if (!ctx?.can("dashboard", "manage")) return { error: "Only administrators can change dashboards." };
  const parsed = z.array(widgetSchema).max(40).safeParse(widgets);
  if (!parsed.success || !z.uuid().safeParse(layoutId).success) return { error: "That layout isn't valid." };
  const supabase = await createUserClient();
  const { data: existing, error: e0 } = await supabase.from("dashboard_widgets").select("id").eq("layout_id", layoutId).eq("household_id", ctx.household.id);
  if (e0) return { error: e0.message };
  const existingIds = new Set((existing ?? []).map((w) => w.id));
  const rows = parsed.data.map((w, position) => {
    const def = WIDGETS[w.type as keyof typeof WIDGETS];
    return {
      ...(existingIds.has(w.id) ? { id: w.id } : {}),
      household_id: ctx.household.id,
      layout_id: layoutId,
      widget_type: w.type,
      position,
      col_span: Math.max(def.min[0], w.colSpan),
      row_span: Math.max(def.min[1], w.rowSpan),
      settings: w.settings as never,
    };
  });
  const keep = new Set(rows.flatMap((r) => ("id" in r ? [r.id as string] : [])));
  const toDelete = [...existingIds].filter((id) => !keep.has(id));
  if (toDelete.length) {
    const { error } = await supabase.from("dashboard_widgets").delete().in("id", toDelete);
    if (error) return { error: error.message };
  }
  const updates = rows.filter((r) => "id" in r);
  const inserts = rows.filter((r) => !("id" in r));
  if (updates.length) {
    const { error } = await supabase.from("dashboard_widgets").upsert(updates);
    if (error) return { error: error.message };
  }
  if (inserts.length) {
    const { error } = await supabase.from("dashboard_widgets").insert(inserts);
    if (error) return { error: error.message };
  }
  revalidatePath("/", "layout");
  return {};
}

const layoutSchema = z.object({ name: z.string().trim().min(1).max(60), orientation: z.enum(["landscape", "portrait", "any"]) });

export async function createLayout(input: unknown, copyFrom?: string): Promise<{ error?: string; id?: string }> {
  const ctx = await getContext();
  if (!ctx?.can("dashboard", "manage")) return { error: "Only administrators can change dashboards." };
  const parsed = layoutSchema.safeParse(input);
  if (!parsed.success) return { error: "Give the layout a name." };
  const supabase = await createUserClient();
  const { data, error } = await supabase.from("dashboard_layouts").insert({ household_id: ctx.household.id, ...parsed.data }).select("id").single();
  if (error) return { error: error.code === "23505" ? "A layout with that name already exists." : error.message };
  if (copyFrom) {
    const { data: src } = await supabase.from("dashboard_widgets").select("widget_type,position,col_span,row_span,settings").eq("layout_id", copyFrom).eq("household_id", ctx.household.id);
    if (src?.length) await supabase.from("dashboard_widgets").insert(src.map((w) => ({ ...w, household_id: ctx.household.id, layout_id: data.id })));
  }
  revalidatePath("/settings/dashboards");
  return { id: data.id };
}

export async function updateLayout(id: string, input: unknown): Promise<{ error?: string }> {
  const ctx = await getContext();
  if (!ctx?.can("dashboard", "manage")) return { error: "Not allowed" };
  const parsed = layoutSchema.safeParse(input);
  if (!parsed.success) return { error: "Give the layout a name." };
  const supabase = await createUserClient();
  const { error } = await supabase.from("dashboard_layouts").update(parsed.data).eq("id", id).eq("household_id", ctx.household.id);
  revalidatePath("/", "layout");
  return error ? { error: error.message } : {};
}

export async function setDefaultLayout(id: string): Promise<{ error?: string }> {
  const ctx = await getContext();
  if (!ctx?.can("dashboard", "manage")) return { error: "Not allowed" };
  const supabase = await createUserClient();
  await supabase.from("dashboard_layouts").update({ is_default: false }).eq("household_id", ctx.household.id).eq("is_default", true);
  const { error } = await supabase.from("dashboard_layouts").update({ is_default: true }).eq("id", id).eq("household_id", ctx.household.id);
  revalidatePath("/", "layout");
  return error ? { error: error.message } : {};
}

export async function deleteLayout(id: string): Promise<{ error?: string }> {
  const ctx = await getContext();
  if (!ctx?.can("dashboard", "manage")) return { error: "Not allowed" };
  const supabase = await createUserClient();
  const { data } = await supabase.from("dashboard_layouts").select("is_default").eq("id", id).single();
  if (data?.is_default) return { error: "Choose another default layout before deleting this one." };
  const { error } = await supabase.from("dashboard_layouts").delete().eq("id", id).eq("household_id", ctx.household.id);
  revalidatePath("/settings/dashboards");
  return error ? { error: error.message } : {};
}
