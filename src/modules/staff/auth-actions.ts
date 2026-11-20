"use server";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { z } from "zod";
import { createUserClient } from "@/lib/supabase/server";
import { systemClient } from "@/lib/supabase/system";
import { rateLimit } from "@/lib/security/rate-limit";
import { clientIpFrom, ipKey, sha256Hex } from "@/lib/security/request";
import { env } from "@/lib/env";
import { log } from "@/lib/log";
import { getStaffContext } from "./session";

export type AuthState = { error?: string; message?: string; enrollment?: { factorId: string; qr: string; secret: string } };

const GENERIC_LOGIN_ERROR = "Email or password is incorrect, or this account doesn't have staff access.";

export async function signIn(_prev: AuthState, fd: FormData): Promise<AuthState> {
  const parsed = z.object({ email: z.email().max(254), password: z.string().min(1).max(200) }).safeParse({
    email: String(fd.get("email") ?? "").trim().toLowerCase(),
    password: fd.get("password"),
  });
  if (!parsed.success) return { error: "Enter your email and password." };
  const h = await headers();
  const ip = clientIpFrom(h);
  const allowed =
    (await rateLimit(`login:ip:${ipKey(ip, "login")}`, 10, 900)) && (await rateLimit(`login:em:${sha256Hex(parsed.data.email).slice(0, 32)}`, 8, 900));
  if (!allowed) return { error: "Too many sign-in attempts. Wait 15 minutes and try again." };

  const supabase = await createUserClient();
  const { data, error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error || !data.user) return { error: GENERIC_LOGIN_ERROR };
  const { data: staff } = await supabase.from("staff_members").select("active").eq("user_id", data.user.id).maybeSingle();
  if (!staff?.active) {
    await supabase.auth.signOut({ scope: "local" });
    return { error: GENERIC_LOGIN_ERROR };
  }
  await supabase.rpc("record_staff_event", { p_action: "auth.sign_in" });
  redirect("/admin/mfa");
}

/** Start TOTP enrollment (removes any abandoned unverified factor first). */
export async function startEnrollment(): Promise<AuthState> {
  const ctx = await getStaffContext();
  if (ctx.state !== "needs_mfa" && ctx.state !== "ready") return { error: "Sign in first." };
  const supabase = ctx.supabase;
  const { data: factors } = await supabase.auth.mfa.listFactors();
  if ((factors?.totp ?? []).some((f) => f.status === "verified")) return { error: "An authenticator is already enrolled. Use it to verify." };
  for (const f of factors?.all ?? []) {
    if (f.status === "unverified") await supabase.auth.mfa.unenroll({ factorId: f.id });
  }
  const { data, error } = await supabase.auth.mfa.enroll({ factorType: "totp", friendlyName: `House Money ${new Date().toISOString().slice(0, 10)}` });
  if (error || !data) return { error: "Couldn't start enrollment. Try again." };
  return { enrollment: { factorId: data.id, qr: data.totp.qr_code, secret: data.totp.secret } };
}

const codeSchema = z.string().regex(/^\d{6}$/, "Enter the 6-digit code from your authenticator app.");

export async function verifyMfa(prev: AuthState, fd: FormData): Promise<AuthState> {
  const code = codeSchema.safeParse(String(fd.get("code") ?? "").replace(/\s/g, ""));
  if (!code.success) return { ...prev, error: code.error.issues[0]!.message };
  const ctx = await getStaffContext();
  if (ctx.state === "anonymous" || ctx.state === "not_staff") return { error: "Your session ended. Sign in again." };
  const h = await headers();
  if (!(await rateLimit(`mfa:${ctx.userId}`, 8, 300)) || !(await rateLimit(`mfa:ip:${ipKey(clientIpFrom(h), "mfa")}`, 20, 300))) {
    return { ...prev, error: "Too many attempts. Wait five minutes and try again." };
  }
  const supabase = ctx.supabase;
  const enrolling = String(fd.get("factorId") ?? "");
  let factorId = enrolling;
  if (!factorId) {
    const { data: factors } = await supabase.auth.mfa.listFactors();
    factorId = factors?.totp.find((f) => f.status === "verified")?.id ?? "";
  }
  if (!factorId) return { error: "No authenticator found. Start enrollment again." };
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code: code.data });
  if (error) return { ...prev, error: "That code didn't work. Check your device's clock and try the newest code." };
  await supabase.rpc("record_staff_event", { p_action: enrolling ? "auth.mfa_enrolled" : "auth.mfa_verified" });
  const next = String(fd.get("next") ?? "");
  redirect(next === "/admin/set-password" ? next : "/admin");
}

const passwordSchema = z
  .string()
  .min(12, "Use at least 12 characters.")
  .max(128)
  .regex(/[a-z]/, "Include a lowercase letter.")
  .regex(/[A-Z]/, "Include an uppercase letter.")
  .regex(/\d/, "Include a number.");

export async function setPassword(_prev: AuthState, fd: FormData): Promise<AuthState> {
  const pw = passwordSchema.safeParse(fd.get("password"));
  if (!pw.success) return { error: pw.error.issues[0]!.message };
  if (fd.get("password") !== fd.get("confirm")) return { error: "The two passwords don't match." };
  const ctx = await getStaffContext();
  if (ctx.state === "anonymous" || ctx.state === "not_staff") return { error: "This link has expired or your access was removed. Ask the site owner for a new invitation." };
  const { error } = await ctx.supabase.auth.updateUser({ password: pw.data });
  if (error) {
    log.warn("staff_password_update_failed", { code: error.code ?? "unknown" });
    return { error: error.code === "weak_password" ? "That password is too weak or commonly used. Choose another." : error.code === "same_password" ? "Choose a password you haven't used here before." : "Couldn't update the password. If you have an authenticator enrolled, verify it first." };
  }
  await ctx.supabase.rpc("record_staff_event", { p_action: "auth.password_set" });
  redirect("/admin/mfa");
}

/** Neutral response whether or not the address belongs to staff. */
export async function requestRecovery(_prev: AuthState, fd: FormData): Promise<AuthState> {
  const message = "If that address belongs to an active staff account, a reset link is on its way.";
  const email = z.email().max(254).safeParse(String(fd.get("email") ?? "").trim().toLowerCase());
  if (!email.success) return { error: "Enter a valid email address." };
  const h = await headers();
  if (!(await rateLimit(`recover:ip:${ipKey(clientIpFrom(h), "recover")}`, 5, 3600))) return { message };
  const sys = systemClient();
  const { data: staff } = await sys.from("staff_members").select("user_id").eq("email", email.data).eq("active", true).maybeSingle();
  if (!staff) return { message };
  const { data, error } = await sys.auth.admin.generateLink({ type: "recovery", email: email.data });
  if (error || !data.properties?.hashed_token) {
    log.error("staff_recovery_link_failed", { code: error?.code ?? "unknown" });
    return { message };
  }
  const url = `${env().NEXT_PUBLIC_SITE_URL}/admin/auth/confirm?type=recovery&token_hash=${encodeURIComponent(data.properties.hashed_token)}`;
  await sys.rpc("system_queue_staff_email", { p_kind: "staff_recovery", p_to: email.data, p_payload: { action_url: url }, p_key: `recovery:${data.properties.hashed_token.slice(0, 24)}` });
  return { message };
}

export async function signOut() {
  const supabase = await createUserClient();
  await supabase.rpc("record_staff_event", { p_action: "auth.sign_out" });
  await supabase.auth.signOut({ scope: "local" });
  redirect("/admin/login?signed_out=1");
}
