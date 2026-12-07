import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createUserClient } from "./supabase/server";
import type { Action, Module, PermissionSet, Role } from "./permissions/defaults";
import type { Database } from "./supabase/database.types";

export type Household = Database["public"]["Tables"]["households"]["Row"];
export type Member = Database["public"]["Tables"]["members"]["Row"];

export interface AppContext {
  userId: string;
  isDevice: boolean;
  deviceId: string | null;
  household: Household;
  role: Role;
  member: Member | null; // null for a display without a profile session
  members: Member[];
  permissions: PermissionSet;
  can: (module: Module, action: Action) => boolean;
}

const getClaims = cache(async () => {
  const supabase = await createUserClient();
  const { data } = await supabase.auth.getClaims();
  return data?.claims ?? null;
});

/** Signed-in user id (JWT verified by Supabase Auth), or null. */
export const getUserId = cache(async () => ((await getClaims())?.sub as string | undefined) ?? null);

/** True when the session belongs to a paired-display account (set at pairing, server-only). */
export const isDeviceLogin = cache(async () => (await getClaims())?.app_metadata?.kind === "device");

/** Full caller context for the (single) household this login or device belongs to. */
export const getContext = cache(async (): Promise<AppContext | null> => {
  const userId = await getUserId();
  if (!userId) return null;
  const supabase = await createUserClient();
  const { data: ctxRows, error } = await supabase.rpc("my_context");
  if (error || !ctxRows?.length) return null;
  const ctx = ctxRows[0]!;
  const [{ data: household }, { data: perms }, { data: members }] = await Promise.all([
    supabase.from("households").select("*").eq("id", ctx.household_id!).single(),
    supabase.rpc("my_permissions", { p_household_id: ctx.household_id! }),
    supabase.from("members").select("*").eq("household_id", ctx.household_id!).eq("is_active", true).order("sort_order").order("created_at"),
  ]);
  if (!household) return null;
  const permissions: PermissionSet = new Set((perms ?? []).filter((p) => p.allowed).map((p) => `${p.module}:${p.action}` as `${string}:${Action}`));
  const all = members ?? [];
  return {
    userId,
    isDevice: Boolean(ctx.device_id),
    deviceId: ctx.device_id,
    household,
    role: ctx.role as Role,
    member: all.find((m) => m.id === ctx.member_id) ?? null,
    members: all,
    permissions,
    can: (module, action) => permissions.has(`${module}:${action}`),
  };
});

/** For pages: redirects to the right entry point when there is no usable context. */
export async function requireContext(opts: { allowDevice?: boolean } = {}): Promise<AppContext> {
  const userId = await getUserId();
  if (!userId) redirect("/login");
  const ctx = await getContext();
  // A display whose pairing was revoked keeps a syntactically valid token until it expires.
  if (!ctx) redirect((await isDeviceLogin()) ? "/pair?revoked=1" : "/onboarding");
  if (ctx.isDevice && !opts.allowDevice && !ctx.member) redirect("/display");
  if (!ctx.household.onboarding_completed_at && !ctx.isDevice && ctx.can("settings", "manage")) redirect("/onboarding");
  return ctx;
}

export async function requirePermission(module: Module, action: Action, opts: { allowDevice?: boolean } = {}) {
  const ctx = await requireContext(opts);
  if (!ctx.can(module, action)) redirect("/home?denied=1");
  return ctx;
}
