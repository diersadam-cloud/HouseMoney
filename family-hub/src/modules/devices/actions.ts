"use server";
import { z } from "zod";
import { randomBytes, randomUUID } from "node:crypto";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createUserClient, PROFILE_COOKIE } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getContext, getUserId, isDeviceLogin } from "@/lib/session";
import { isLimited, rateLimit, recordFailure } from "@/lib/security/rate-limit";
import { clientIp } from "@/lib/security/request";
import { deviceSettingsSchema } from "@/lib/settings";
import { devicePolicySchema } from "@/lib/devices/policy";
import type { FormState } from "@/modules/auth/actions";

export async function createPairing(name: string, layoutId: string | null): Promise<{ error?: string; code?: string; expiresAt?: string }> {
  const ctx = await getContext();
  if (!ctx?.can("devices", "manage")) return { error: "Only administrators can pair displays." };
  const n = z.string().trim().min(1).max(60).safeParse(name);
  if (!n.success) return { error: "Name the display, e.g. “Kitchen”." };
  const supabase = await createUserClient();
  const { data, error } = await supabase.rpc("create_device_pairing", { p_household_id: ctx.household.id, p_device_name: n.data, p_layout_id: layoutId as string });
  if (error || !data?.[0]) return { error: error?.message ?? "Could not create a pairing code." };
  return { code: data[0].code, expiresAt: data[0].expires_at };
}

/**
 * Runs on the display being paired. Creates a dedicated auth user for the device
 * (random credentials that are never stored or shown), claims the code atomically,
 * and signs this browser in as the device.
 */
export async function claimPairing(_: FormState, form: FormData): Promise<FormState> {
  const ip = await clientIp();
  // Only wrong or expired codes count towards the limit (brute-force protection); successful pairings don't.
  const key = `pair:${ip}`;
  if (isLimited(key, 10).limited) return { error: "Too many attempts. Wait a few minutes and try again." };
  const fail = (error: string) => { recordFailure(key, 15 * 60_000); return { error }; };
  const code = String(form.get("code") ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (!/^[A-Z0-9]{8}$/.test(code)) return fail("Enter the 8-character code shown in Settings → Device management.");
  if (await getUserId()) {
    if (!(await isDeviceLogin())) return { error: "This browser is signed in to an account. Sign out first, then pair." };
    await (await createUserClient()).auth.signOut().catch(() => undefined); // stale revoked-display session
  }
  const admin = createAdminClient();
  const { data: valid } = await admin.rpc("pairing_code_valid", { p_code: code });
  if (!valid) return fail("That code is invalid or expired. Create a new one in Settings → Device management.");
  const email = `device-${randomUUID()}@devices.familyhub.invalid`;
  const password = randomBytes(36).toString("base64url");
  const { data: created, error: e1 } = await admin.auth.admin.createUser({ email, password, email_confirm: true, app_metadata: { kind: "device" } });
  if (e1 || !created.user) return { error: "Could not register this display. Try again." };
  const ua = (await headers()).get("user-agent") ?? "";
  const { error: e2 } = await admin.rpc("claim_device_pairing", { p_code: code, p_auth_user_id: created.user.id, p_user_agent: ua.slice(0, 400) });
  if (e2) {
    await admin.auth.admin.deleteUser(created.user.id);
    return fail("That code is invalid or expired. Create a new one in Settings → Device management.");
  }
  const supabase = await createUserClient();
  const { error: e3 } = await supabase.auth.signInWithPassword({ email, password });
  if (e3) return { error: "Paired, but signing this display in failed. Try pairing again." };
  redirect("/display");
}

const deviceUpdate = z.object({
  name: z.string().trim().min(1).max(60),
  layoutId: z.uuid().nullable(),
  allowProfileSwitching: z.boolean(),
  intercomEnabled: z.boolean().default(true),
  allowDropin: z.boolean().default(false),
  maxProfileRole: z.enum(["admin", "adult", "teen", "child", "guest"]),
  settings: deviceSettingsSchema,
});

export async function updateDevice(id: string, input: unknown): Promise<{ error?: string }> {
  const ctx = await getContext();
  if (!ctx?.can("devices", "manage")) return { error: "Not allowed" };
  const v = deviceUpdate.safeParse(input);
  if (!v.success) return { error: "Check the display settings." };
  const supabase = await createUserClient();
  const { data, error } = await supabase.from("devices").update({ name: v.data.name, layout_id: v.data.layoutId, allow_profile_switching: v.data.allowProfileSwitching, intercom_enabled: v.data.intercomEnabled, allow_dropin: v.data.intercomEnabled && v.data.allowDropin, max_profile_role: v.data.maxProfileRole, settings: v.data.settings as never }).eq("id", id).eq("household_id", ctx.household.id).select("id");
  revalidatePath("/settings/devices");
  if (error) return { error: error.message };
  return data?.length ? {} : { error: "Display not found." };
}

export async function requestRefresh(id: string): Promise<{ error?: string }> {
  const ctx = await getContext();
  if (!ctx?.can("devices", "manage")) return { error: "Not allowed" };
  const supabase = await createUserClient();
  const { error } = await supabase.from("devices").update({ refresh_requested_at: new Date().toISOString() }).eq("id", id).eq("household_id", ctx.household.id);
  revalidatePath("/settings/devices");
  return error ? { error: error.message } : {};
}

export async function revokeDevice(id: string): Promise<{ error?: string }> {
  const ctx = await getContext();
  if (!ctx?.can("devices", "manage")) return { error: "Not allowed" };
  const supabase = await createUserClient();
  const { data: authUserId, error } = await supabase.rpc("revoke_device", { p_device_id: id });
  if (error) return { error: error.message };
  // Deleting the device's auth user invalidates its refresh tokens immediately.
  if (authUserId) await createAdminClient().auth.admin.deleteUser(authUserId as string).catch(() => undefined);
  revalidatePath("/settings/devices");
  return {};
}

// ---------------------------------------------------------------------------
// Profile sessions on a shared display
// ---------------------------------------------------------------------------
export async function startProfileSession(memberId: string, pin: string | null): Promise<{ error?: string; needsPin?: boolean }> {
  const ctx = await getContext();
  if (!ctx?.isDevice) return { error: "Profile switching is only for paired displays." };
  const rl = rateLimit(`pin:${ctx.deviceId}`, 20, 5 * 60_000);
  if (!rl.ok) return { error: "Too many attempts. Wait a few minutes." };
  if (pin !== null && !/^\d{4,8}$/.test(pin)) return { error: "Wrong PIN." };
  const supabase = await createUserClient();
  const { data, error } = await supabase.rpc("start_profile_session", { p_member_id: memberId, p_pin: pin as string });
  if (error) return { error: error.message };
  if (!data?.length) return pin === null ? { needsPin: true } : { error: "Wrong PIN." };
  const s = data[0]!;
  (await cookies()).set(PROFILE_COOKIE, s.token, {
    httpOnly: true, sameSite: "strict", secure: process.env.APP_ENV === "production", path: "/", expires: new Date(s.expires_at),
  });
  revalidatePath("/", "layout");
  return {};
}

export async function endProfileSession(): Promise<void> {
  const supabase = await createUserClient();
  await supabase.rpc("end_profile_session");
  (await cookies()).delete(PROFILE_COOKIE);
  revalidatePath("/", "layout");
}

/** Keeps an active profile session alive while someone is using the screen. */
export async function touchProfileSession(): Promise<{ expiresAt: string | null }> {
  const supabase = await createUserClient();
  const { data } = await supabase.rpc("touch_profile_session");
  if (data) (await cookies()).set(PROFILE_COOKIE, (await cookies()).get(PROFILE_COOKIE)?.value ?? "", { httpOnly: true, sameSite: "strict", secure: process.env.APP_ENV === "production", path: "/", expires: new Date(data) });
  return { expiresAt: data ?? null };
}

/** The display reports what happened to a command (delivered, done, failed, unsupported). */
export async function ackCommand(commandId: string, status: "delivered" | "done" | "failed" | "unsupported", result: Record<string, unknown> | null = null): Promise<{ error?: string }> {
  if (!z.uuid().safeParse(commandId).success || !["delivered", "done", "failed", "unsupported"].includes(status)) return { error: "Invalid request." };
  const supabase = await createUserClient();
  const { error } = await supabase.rpc("ack_device_command", { p_command_id: commandId, p_status: status, p_result: (result ?? undefined) as never });
  return error ? { error: error.message } : {};
}

// ---------------------------------------------------------------------------
// Device management (administrators: devices:manage)
// ---------------------------------------------------------------------------
const POLICY_SECTIONS = ["volume", "screen", "kiosk", "audio", "announcements"] as const;
type Section = (typeof POLICY_SECTIONS)[number];

async function manager() {
  const ctx = await getContext();
  return ctx?.can("devices", "manage") ? ctx : null;
}

export async function setDeviceRoom(deviceId: string, room: string): Promise<{ error?: string }> {
  if (!(await manager())) return { error: "Only administrators can manage devices." };
  const v = z.object({ id: z.uuid(), room: z.string().trim().max(40) }).safeParse({ id: deviceId, room });
  if (!v.success) return { error: "Room names are up to 40 characters." };
  const supabase = await createUserClient();
  const { data, error } = await supabase.from("devices").update({ room: v.data.room || null }).eq("id", deviceId).select("id");
  if (error || !data.length) return { error: error?.message ?? "Device not found." };
  revalidatePath("/settings/devices");
  return {};
}

/**
 * Saves policy sections for one device (override) or for all devices (household default,
 * deviceId = null). `section: null` in the patch removes a device override so it follows
 * the household again. Each section is validated in full before it is stored.
 */
export async function saveDevicePolicy(deviceId: string | null, patch: Partial<Record<Section, unknown | null>>): Promise<{ error?: string }> {
  const ctx = await manager();
  if (!ctx) return { error: "Only administrators can manage devices." };
  if (deviceId && !z.uuid().safeParse(deviceId).success) return { error: "Invalid device." };
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(patch)) {
    if (!POLICY_SECTIONS.includes(k as Section)) return { error: `Unknown setting ${k}.` };
    if (v === null) { clean[k] = null; continue; }
    const r = devicePolicySchema.shape[k as Section].safeParse(v);
    if (!r.success) return { error: `Check the ${k} settings: ${r.error.issues[0]?.message ?? "invalid"}` };
    if (k === "volume" && (r.data as { min: number; max: number }).min > (r.data as { min: number; max: number }).max) return { error: "The minimum volume can't be above the maximum." };
    clean[k] = r.data;
  }
  const supabase = await createUserClient();
  const merge = (cur: unknown) => {
    const out = { ...((cur && typeof cur === "object") ? cur as Record<string, unknown> : {}) };
    for (const [k, v] of Object.entries(clean)) { if (v === null) delete out[k]; else out[k] = v; }
    return out;
  };
  if (deviceId) {
    const { data: d } = await supabase.from("devices").select("policy").eq("id", deviceId).single();
    const { data, error } = await supabase.from("devices").update({ policy: merge(d?.policy) as never }).eq("id", deviceId).select("id");
    if (error || !data.length) return { error: error?.message ?? "Device not found." };
    await supabase.rpc("send_device_command", { p_device_ids: [deviceId], p_kind: "apply_policy" });
  } else {
    const { data: cur } = await supabase.from("device_policies").select("policy").eq("household_id", ctx.household.id).maybeSingle();
    const { error } = await supabase.from("device_policies").upsert({ household_id: ctx.household.id, policy: merge(cur?.policy) as never, updated_by_member: ctx.member?.id ?? null });
    if (error) return { error: error.message };
  }
  revalidatePath("/settings/devices");
  return {};
}

/** Makes one device's settings the household default and clears every device override. */
export async function applyDeviceToAll(deviceId: string): Promise<{ error?: string }> {
  const ctx = await manager();
  if (!ctx || !z.uuid().safeParse(deviceId).success) return { error: "Only administrators can manage devices." };
  const supabase = await createUserClient();
  const [{ data: d }, { data: hp }] = await Promise.all([
    supabase.from("devices").select("policy,settings").eq("id", deviceId).single(),
    supabase.from("device_policies").select("policy").eq("household_id", ctx.household.id).maybeSingle(),
  ]);
  if (!d) return { error: "Device not found." };
  const merged = { ...((hp?.policy as Record<string, unknown>) ?? {}), ...((d.policy as Record<string, unknown>) ?? {}) };
  const { error } = await supabase.from("device_policies").upsert({ household_id: ctx.household.id, policy: merged as never, updated_by_member: ctx.member?.id ?? null });
  if (error) return { error: error.message };
  // Screen behaviour (screensaver, dimming, sleep, briefing) is copied too.
  const { data: others, error: e2 } = await supabase.from("devices").update({ policy: {} as never, settings: d.settings }).eq("household_id", ctx.household.id).is("revoked_at", null).select("id");
  if (e2) return { error: e2.message };
  if (others?.length) await supabase.rpc("send_device_command", { p_device_ids: others.map((o) => o.id), p_kind: "apply_policy" });
  revalidatePath("/settings/devices");
  return {};
}

const COMMANDS = ["set_volume", "mute", "unmute", "set_brightness", "test_sound", "speak", "wake", "reload", "apply_policy", "exit_kiosk", "sleep", "restart_app", "reboot"] as const;
export async function sendCommand(deviceIds: string[], kind: (typeof COMMANDS)[number], payload: Record<string, unknown> = {}): Promise<{ error?: string; sent?: number }> {
  if (!(await manager())) return { error: "Only administrators can manage devices." };
  const v = z.object({ ids: z.array(z.uuid()).min(1).max(50), kind: z.enum(COMMANDS), level: z.number().int().min(0).max(100).optional(), text: z.string().max(500).optional() })
    .safeParse({ ids: deviceIds, kind, ...payload });
  if (!v.success) return { error: "Invalid command." };
  if (!rateLimit(`device-cmd:${deviceIds.join(",")}`, 30, 60_000).ok) return { error: "Too many commands — wait a moment." };
  const supabase = await createUserClient();
  const { data, error } = await supabase.rpc("send_device_command", { p_device_ids: v.data.ids, p_kind: kind, p_payload: payload as never });
  if (error) return { error: error.message };
  revalidatePath("/settings/devices");
  return { sent: data ?? 0 };
}

export async function ackAnnouncement(deliveryId: string, status: "delivered" | "playing" | "played" | "skipped_quiet" | "failed" | "expired", detail: string | null = null): Promise<{ error?: string }> {
  if (!z.uuid().safeParse(deliveryId).success) return { error: "Invalid request." };
  const supabase = await createUserClient();
  const { error } = await supabase.rpc("ack_announcement", { p_delivery_id: deliveryId, p_status: status, p_detail: detail ?? undefined });
  return error ? { error: error.message } : {};
}

/**
 * Lets an owner or administrator leave Android kiosk mode at the tablet. The PIN is
 * checked by the same database function as profile switching (with its lockouts); the
 * short profile session it opens is closed again straight away.
 */
export async function authorizeKioskExit(memberId: string, pin: string): Promise<{ error?: string; ok?: boolean }> {
  const ctx = await getContext();
  if (!ctx?.isDevice) return { error: "Only a paired display can leave kiosk mode." };
  if (!z.uuid().safeParse(memberId).success || !/^\d{4,8}$/.test(pin)) return { error: "Wrong PIN." };
  if (!rateLimit(`pin:${ctx.deviceId}`, 20, 5 * 60_000).ok) return { error: "Too many attempts. Wait a few minutes." };
  const supabase = await createUserClient();
  const { data, error } = await supabase.rpc("start_profile_session", { p_member_id: memberId, p_pin: pin });
  if (error) return { error: error.message };
  if (!data?.length) return { error: "Wrong PIN." };
  await supabase.rpc("end_profile_session");
  if (!["owner", "admin"].includes(data[0]!.member_role)) return { error: "Only an owner or administrator can leave kiosk mode." };
  await supabase.rpc("send_device_command", { p_device_ids: [ctx.deviceId!], p_kind: "apply_policy" }).then(() => undefined, () => undefined);
  return { ok: true };
}
