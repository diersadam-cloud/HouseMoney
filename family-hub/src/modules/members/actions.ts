"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { createUserClient } from "@/lib/supabase/server";
import { getContext } from "@/lib/session";
import type { FormState } from "@/modules/auth/actions";

const list = (max: number) =>
  z.string().optional().default("").transform((s) => s.split(",").map((x) => x.trim()).filter(Boolean).slice(0, max));

const memberSchema = z.object({
  id: z.uuid().optional().or(z.literal("")),
  kind: z.enum(["person", "pet"]).default("person"),
  displayName: z.string().trim().min(1, "Add a name").max(60),
  role: z.enum(["admin", "adult", "teen", "child", "guest"]).default("child"),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#5f7254"),
  avatarEmoji: z.string().trim().max(16).optional().default(""),
  birthday: z.string().regex(/^(\d{4}-\d{2}-\d{2})?$/, "Use a valid date").optional().default(""),
  species: z.string().trim().max(40).optional().default(""),
  dietaryPreferences: list(20),
  allergies: list(20),
  interests: list(20),
  notes: z.string().trim().max(2000).optional().default(""),
  simpleView: z.enum(["auto", "on", "off"]).optional().default("auto"),
});

export async function saveMember(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await getContext();
  if (!ctx) return { error: "Sign in again." };
  const parsed = memberSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { fieldErrors: Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0]), i.message])) };
  const v = parsed.data;
  const isSelf = v.id && v.id === ctx.member?.id;
  if (!v.id && !ctx.can("members", "create")) return { error: "You don't have permission to add family members." };
  if (v.id && !isSelf && !ctx.can("members", "edit")) return { error: "You don't have permission to edit this profile." };
  const row = {
    kind: v.kind,
    display_name: v.displayName,
    color: v.color,
    avatar_emoji: v.avatarEmoji || null,
    birthday: v.birthday || null,
    species: v.kind === "pet" ? v.species || null : null,
    dietary_preferences: v.dietaryPreferences,
    allergies: v.allergies,
    interests: v.interests,
    notes: v.notes || null,
  };
  const supabase = await createUserClient();
  if (v.id) {
    const existing = ctx.members.find((m) => m.id === v.id);
    const { kind: _kind, ...rest } = row;
    void _kind;
    const update: Partial<typeof rest> & { role?: typeof v.role; simple_view?: boolean | null } = { ...rest };
    // The kids' view is set by grown-ups, not by the person themselves.
    if (!isSelf) update.simple_view = v.simpleView === "auto" ? null : v.simpleView === "on";
    // Role changes only for non-owner profiles, by people allowed to edit members.
    if (existing && existing.role !== "owner" && !isSelf && existing.kind === "person" && v.role !== existing.role) update.role = v.role;
    const { error } = await supabase.from("members").update(update).eq("id", v.id).eq("household_id", ctx.household.id);
    if (error) return { error: friendly(error.message) };
  } else {
    const nextOrder = Math.max(0, ...ctx.members.map((m) => m.sort_order)) + 1;
    const role = v.kind === "pet" ? "guest" : v.role === "admin" ? "adult" : v.role; // admins need a login → invitation
    const { error } = await supabase.from("members").insert({ ...row, household_id: ctx.household.id, role, sort_order: nextOrder, simple_view: v.simpleView === "auto" ? null : v.simpleView === "on" });
    if (error) return { error: friendly(error.message) };
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

function friendly(msg: string) {
  if (/row-level security/.test(msg)) return "You don't have permission to do that.";
  return msg;
}

export async function removeMember(memberId: string): Promise<{ error?: string }> {
  const ctx = await getContext();
  if (!ctx?.can("members", "delete")) return { error: "You don't have permission to remove family members." };
  const supabase = await createUserClient();
  const { data, error } = await supabase.from("members").update({ is_active: false }).eq("id", memberId).eq("household_id", ctx.household.id).select("id");
  if (error) return { error: friendly(error.message) };
  if (!data?.length) return { error: "That profile couldn't be removed." };
  revalidatePath("/", "layout");
  return {};
}

export async function setPin(memberId: string, pin: string | null): Promise<{ error?: string }> {
  const ctx = await getContext();
  if (!ctx) return { error: "Sign in again." };
  if (pin !== null && !/^\d{4,8}$/.test(pin)) return { error: "Use 4 to 8 digits." };
  const supabase = await createUserClient();
  const { error } = await supabase.rpc("set_member_pin", { p_member_id: memberId, p_pin: pin as string });
  if (error) return { error: error.message.includes("Not allowed") ? "You can't change this PIN." : error.message };
  revalidatePath("/family");
  return {};
}

export async function createInvite(role: "admin" | "adult" | "teen" | "guest", memberId: string | null, email: string | null): Promise<{ error?: string; url?: string; expiresAt?: string }> {
  const ctx = await getContext();
  if (!ctx?.can("members", "manage")) return { error: "Only administrators can invite people." };
  const supabase = await createUserClient();
  const { data, error } = await supabase.rpc("create_invitation", { p_household_id: ctx.household.id, p_role: role, p_member_id: memberId as string, p_email: email as string });
  if (error || !data?.[0]) return { error: error?.message ?? "Could not create the invitation." };
  revalidatePath("/family");
  const { env } = await import("@/lib/env");
  return { url: `${env().NEXT_PUBLIC_APP_URL}/invite/${data[0].token}`, expiresAt: data[0].expires_at };
}

export async function revokeInvite(id: string): Promise<{ error?: string }> {
  const supabase = await createUserClient();
  const { error } = await supabase.rpc("revoke_invitation", { p_invitation_id: id });
  revalidatePath("/family");
  return error ? { error: error.message } : {};
}

/**
 * Sets a new password for someone's login (there's no email on the home network for reset links).
 * Admins only; only the owner can reset another admin's or the owner's password. Audited.
 */
export async function resetPassword(memberId: string, password: string): Promise<{ error?: string }> {
  const ctx = await getContext();
  if (!ctx?.member || ctx.isDevice || !ctx.can("members", "manage")) return { error: "Only administrators can reset passwords." };
  if (!z.uuid().safeParse(memberId).success) return { error: "Invalid person." };
  if (password.length < 10 || password.length > 72) return { error: "Use 10 to 72 characters." };
  const target = ctx.members.find((m) => m.id === memberId);
  if (!target?.user_id) return { error: "This person doesn't have a login." };
  if ((target.role === "owner" || target.role === "admin") && ctx.role !== "owner" && target.id !== ctx.member.id) return { error: "Only the owner can reset an administrator's password." };
  const { createAdminClient } = await import("@/lib/supabase/admin");
  const admin = createAdminClient();
  const { error } = await admin.auth.admin.updateUserById(target.user_id, { password });
  if (error) return { error: "The password couldn't be changed." };
  await admin.from("audit_logs").insert({ household_id: ctx.household.id, actor_user_id: ctx.userId, actor_member_id: ctx.member.id, action: "member.password_reset", entity_type: "member", entity_id: target.id, details: {} });
  return {};
}
