"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { createUserClient } from "@/lib/supabase/server";
import { getContext } from "@/lib/session";
import { ACTIONS, MODULES } from "@/lib/permissions/defaults";

// Owner and administrator always have full access (prevents locking the household out of its own settings).
const EDITABLE_ROLES = ["adult", "teen", "child", "guest", "display"] as const;

const rolePerm = z.object({
  role: z.enum(EDITABLE_ROLES),
  module: z.enum(MODULES as unknown as [string, ...string[]]),
  action: z.enum(ACTIONS as unknown as [string, ...string[]]),
  allowed: z.boolean().nullable(), // null = reset to built-in default
});

export async function setRolePermission(input: unknown): Promise<{ error?: string }> {
  const ctx = await getContext();
  if (!ctx?.can("settings", "manage")) return { error: "Only administrators can change permissions." };
  const v = rolePerm.safeParse(input);
  if (!v.success) return { error: "Invalid permission." };
  const { role, module, action, allowed } = v.data;
  const supabase = await createUserClient();
  const base = { household_id: ctx.household.id, role: role as never, module, action };
  const { error } = allowed === null
    ? await supabase.from("role_permissions").delete().match(base)
    : await supabase.from("role_permissions").upsert({ ...base, allowed, updated_at: new Date().toISOString() });
  revalidatePath("/", "layout");
  return error ? { error: error.message } : {};
}

export async function requeueJob(id: number): Promise<{ error?: string }> {
  const supabase = await createUserClient();
  const { error } = await supabase.rpc("requeue_dead_job", { p_job_id: id });
  revalidatePath("/settings/jobs");
  return error ? { error: error.message } : {};
}
