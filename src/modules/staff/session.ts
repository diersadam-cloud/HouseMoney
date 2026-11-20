import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createUserClient } from "@/lib/supabase/server";
import type { Database } from "@/lib/supabase/database.types";

export type Permission =
  | "staff.view" | "content.view" | "content.edit" | "content.review" | "content.publish" | "media.upload"
  | "assumptions.edit" | "assumptions.approve" | "subscribers.view" | "inquiries.view" | "inquiries.manage"
  | "sponsors.view" | "sponsors.manage" | "reports.view" | "outbox.view" | "audit.view" | "staff.manage" | "settings.manage";

type StaffRow = Database["public"]["Tables"]["staff_members"]["Row"];
type UserClient = Awaited<ReturnType<typeof createUserClient>>;

export type StaffContext =
  | { state: "anonymous" }
  | { state: "not_staff"; userId: string; supabase: UserClient }
  | { state: "needs_mfa"; userId: string; staff: StaffRow; supabase: UserClient }
  | { state: "ready"; userId: string; staff: StaffRow; permissions: Set<Permission>; supabase: UserClient; sessionExpiresAt: number };

/**
 * Resolve the caller's staff context ON THE SERVER for each request:
 * 1. getClaims() verifies the access-token JWT (never trusts getSession()).
 * 2. The CURRENT staff_members row is read from the database, so a revoked
 *    member is rejected even while holding an unexpired token.
 * 3. MFA: the token's aal must be "aal2".
 * 4. Permissions come from the database (my_permissions), which re-checks 1–3.
 */
export const getStaffContext = cache(async (): Promise<StaffContext> => {
  const supabase = await createUserClient();
  const { data, error } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (error || !claims?.sub) return { state: "anonymous" };
  const userId = claims.sub;
  const { data: staff } = await supabase.from("staff_members").select("*").eq("user_id", userId).maybeSingle();
  if (!staff || !staff.active) return { state: "not_staff", userId, supabase };
  if (claims.aal !== "aal2") return { state: "needs_mfa", userId, staff, supabase };
  const { data: perms } = await supabase.rpc("my_permissions");
  return {
    state: "ready",
    userId,
    staff,
    permissions: new Set((perms ?? []) as Permission[]),
    supabase,
    sessionExpiresAt: typeof claims.exp === "number" ? claims.exp : 0,
  };
});

export type ReadyContext = Extract<StaffContext, { state: "ready" }>;

/** For pages: redirect anyone who isn't fully authenticated staff with the permission. */
export async function requireStaffPage(permission?: Permission): Promise<ReadyContext> {
  const ctx = await getStaffContext();
  if (ctx.state === "anonymous") redirect("/admin/login");
  if (ctx.state === "not_staff") redirect("/admin/login?error=no_access");
  if (ctx.state === "needs_mfa") redirect("/admin/mfa");
  if (permission && !ctx.permissions.has(permission)) redirect("/admin?denied=" + encodeURIComponent(permission));
  return ctx;
}

export class ActionAuthError extends Error {}

/** For server actions and route handlers: throw (never redirect silently) when unauthorized. */
export async function requireStaffAction(permission: Permission): Promise<ReadyContext> {
  const ctx = await getStaffContext();
  if (ctx.state !== "ready") throw new ActionAuthError("not_authenticated");
  if (!ctx.permissions.has(permission)) throw new ActionAuthError("forbidden");
  return ctx;
}

export type ActionResult = { ok: true; message?: string } | { ok: false; error: string };

/** Map database/auth errors to safe, specific staff-facing messages. */
export function describeError(err: unknown): string {
  if (err instanceof ActionAuthError) {
    return err.message === "forbidden" ? "You don't have permission to do that." : "Your session has ended. Sign in again.";
  }
  const e = err as { code?: string; message?: string } | null;
  switch (e?.code) {
    case "42501":
      return e.message?.startsWith("permission denied") ? "You don't have permission to do that." : (e.message ?? "Not allowed.");
    case "HM409":
      return `Edit conflict: ${e.message?.replace(/^edit conflict: /, "") ?? "someone else changed this"}. Reload to see the latest version.`;
    case "HM422":
    case "22023":
    case "23514":
      return e.message ?? "That change isn't allowed in the current state.";
    case "23505":
      return "Something with that identifier already exists.";
    case "P0002":
      return "That item no longer exists.";
    default:
      return "Something went wrong and nothing was changed. Try again, and contact the site owner if it keeps happening.";
  }
}
