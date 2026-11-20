"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { systemClient } from "@/lib/supabase/system";
import { env } from "@/lib/env";
import { log } from "@/lib/log";
import { after } from "next/server";
import { processOutbox } from "@/lib/email/outbox";
import { describeError, requireStaffAction, type ActionResult } from "./session";

const memberSchema = z.object({
  email: z.email().max(254).transform((e) => e.toLowerCase()),
  display_name: z.string().trim().min(1).max(120),
  role: z.enum(["owner", "editor", "reviewer"]),
  can_publish: z.boolean(),
  can_review: z.boolean(),
  review_qualification: z.string().trim().max(500),
});

function readMember(fd: FormData) {
  return memberSchema.safeParse({
    email: String(fd.get("email") ?? "").trim(),
    display_name: fd.get("display_name"),
    role: fd.get("role"),
    can_publish: fd.get("can_publish") === "on",
    can_review: fd.get("can_review") === "on",
    review_qualification: String(fd.get("review_qualification") ?? ""),
  });
}

/**
 * Invite: the owner's authorization is verified with their own session first;
 * the Auth admin API (privileged) is used only to create the account and a
 * single-use link; membership is then written AS THE OWNER through
 * staff_upsert_member, which re-checks staff.manage + MFA in the database.
 */
export async function inviteStaff(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const ctx = await requireStaffAction("staff.manage");
    const m = readMember(fd);
    if (!m.success) return { ok: false, error: "Check the name, email, and role." };
    if (m.data.can_review && m.data.review_qualification.length < 10) return { ok: false, error: "Reviewers need a verified qualification statement (what you checked, and how)." };
    const sys = systemClient();
    const { data, error } = await sys.auth.admin.generateLink({ type: "invite", email: m.data.email });
    if (error || !data.user || !data.properties?.hashed_token) {
      return { ok: false, error: error?.code === "email_exists" ? "An account with that email already exists. Edit the existing staff member instead." : "Couldn't create the invitation." };
    }
    const { error: upErr } = await ctx.supabase.rpc("staff_upsert_member", {
      p_user_id: data.user.id,
      p_email: m.data.email,
      p_display_name: m.data.display_name,
      p_role: m.data.role,
      p_can_publish: m.data.can_publish,
      p_can_review: m.data.can_review,
      p_review_qualification: m.data.review_qualification,
    });
    if (upErr) {
      await sys.auth.admin.deleteUser(data.user.id); // roll back the orphaned auth account
      return { ok: false, error: describeError(upErr) };
    }
    const link = `${env().NEXT_PUBLIC_SITE_URL}/admin/auth/confirm?type=invite&token_hash=${encodeURIComponent(data.properties.hashed_token)}`;
    await sys.rpc("system_queue_staff_email", { p_kind: "staff_invite", p_to: m.data.email, p_payload: { action_url: link }, p_key: `invite:${data.user.id}` });
    after(() => processOutbox(5).catch(() => undefined));
    revalidatePath("/admin/staff");
    return { ok: true, message: `Invitation queued for ${m.data.email}. Check the email outbox for delivery status.` };
  } catch (e) {
    return { ok: false, error: describeError(e) };
  }
}

export async function updateStaff(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const ctx = await requireStaffAction("staff.manage");
    const userId = z.uuid().parse(fd.get("user_id"));
    const m = readMember(fd);
    if (!m.success) return { ok: false, error: "Check the fields." };
    if (m.data.can_review && m.data.review_qualification.length < 10) return { ok: false, error: "Reviewers need a verified qualification statement." };
    const { error } = await ctx.supabase.rpc("staff_upsert_member", {
      p_user_id: userId, p_email: m.data.email, p_display_name: m.data.display_name, p_role: m.data.role,
      p_can_publish: m.data.can_publish, p_can_review: m.data.can_review, p_review_qualification: m.data.review_qualification,
    });
    if (error) return { ok: false, error: describeError(error) };
    revalidatePath("/admin/staff");
    return { ok: true, message: "Saved." };
  } catch (e) {
    return { ok: false, error: describeError(e) };
  }
}

/**
 * Revoke: membership is deactivated in the database first (immediately blocks
 * every RLS-protected operation, even with an unexpired access token), then
 * the Auth account is banned so refresh tokens can't mint new sessions.
 * Already-issued access tokens remain cryptographically valid until expiry
 * (jwt_expiry, 15 minutes) but carry no data access.
 */
export async function setStaffActive(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const ctx = await requireStaffAction("staff.manage");
    const userId = z.uuid().parse(fd.get("user_id"));
    const active = fd.get("active") === "true";
    const { error } = await ctx.supabase.rpc("staff_set_active", { p_user_id: userId, p_active: active });
    if (error) return { ok: false, error: describeError(error) };
    const { error: banErr } = await systemClient().auth.admin.updateUserById(userId, { ban_duration: active ? "none" : "876000h" });
    if (banErr) log.error("staff_ban_update_failed", { code: banErr.code ?? "unknown" });
    revalidatePath("/admin/staff");
    return { ok: true, message: active ? "Access restored. They can sign in again." : "Access revoked. Database access ended immediately; sign-in and session refresh are blocked." };
  } catch (e) {
    return { ok: false, error: describeError(e) };
  }
}

/** Recovery for a lost authenticator: removes all factors so the member re-enrolls at next sign-in. */
export async function resetStaffMfa(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const ctx = await requireStaffAction("staff.manage");
    const userId = z.uuid().parse(fd.get("user_id"));
    if (userId === ctx.userId) return { ok: false, error: "You can't reset your own authenticator. Another owner (or the bootstrap procedure) must do it." };
    const sys = systemClient();
    const { data } = await sys.auth.admin.mfa.listFactors({ userId });
    for (const f of data?.factors ?? []) await sys.auth.admin.mfa.deleteFactor({ userId, id: f.id });
    await sys.from("audit_events").insert({ actor_id: ctx.userId, actor_kind: "staff", action: "staff.mfa_reset", target_type: "staff_member", target_id: userId });
    return { ok: true, message: "Authenticator removed. They'll be asked to enroll a new one at next sign-in." };
  } catch (e) {
    return { ok: false, error: describeError(e) };
  }
}
