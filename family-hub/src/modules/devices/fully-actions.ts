"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { getContext } from "@/lib/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { callFully, FULLY_COMMANDS, FullyRemoteError, normalizeFullyUrl, type FullyCommand } from "@/lib/devices/fully-remote";
import { runFullyRemote, storeFullyRemote } from "@/lib/devices/fully-connection";

type Result = { error?: string; message?: string };

async function managedDevice(deviceId: string) {
  const ctx = await getContext();
  if (!ctx?.member || ctx.isDevice || !ctx.can("devices", "manage")) return { ctx: null, error: "Only household admins can manage tablets." };
  if (!z.uuid().safeParse(deviceId).success) return { ctx: null, error: "Unknown display." };
  const admin = createAdminClient();
  const { data: d } = await admin.from("devices").select("id,name,household_id,revoked_at").eq("id", deviceId).eq("household_id", ctx.household.id).maybeSingle();
  if (!d || d.revoked_at) return { ctx: null, error: "Unknown display." };
  return { ctx, admin, device: d, error: null };
}

const setupSchema = z.object({ baseUrl: z.string().trim().min(3).max(200), authKind: z.enum(["token", "password"]), secret: z.string().min(1, "Enter the token or password").max(500) });

/** Saves Fully Remote Admin access for one tablet after a live getDeviceInfo succeeds. */
export async function saveFullyRemote(deviceId: string, input: unknown): Promise<Result> {
  const m = await managedDevice(deviceId);
  if (!m.ctx) return { error: m.error! };
  const v = setupSchema.safeParse(input);
  if (!v.success) return { error: v.error.issues[0]?.message ?? "Check the details." };
  let base: string;
  try {
    base = normalizeFullyUrl(v.data.baseUrl);
    await callFully(base, "getDeviceInfo", { kind: v.data.authKind, secret: v.data.secret });
  } catch (e) { return { error: e instanceof FullyRemoteError ? e.message : "Couldn't reach the tablet." }; }
  await storeFullyRemote(m.admin, m.ctx.household.id, deviceId, base, { kind: v.data.authKind, secret: v.data.secret });
  await runFullyRemote(m.admin, deviceId, "getDeviceInfo").catch(() => undefined);
  await m.admin.from("audit_logs").insert({ household_id: m.ctx.household.id, actor_user_id: m.ctx.userId, actor_member_id: m.ctx.member!.id, action: "device.fully_connected", entity_type: "device", entity_id: deviceId, details: { base_url: base, auth: v.data.authKind } });
  revalidatePath("/settings/devices"); revalidatePath("/settings/system");
  return { message: `Connected to Fully Kiosk on ${m.device.name}.` };
}

export async function removeFullyRemote(deviceId: string): Promise<Result> {
  const m = await managedDevice(deviceId);
  if (!m.ctx) return { error: m.error! };
  await m.admin.from("device_remote_admin").delete().eq("device_id", deviceId);
  await m.admin.from("audit_logs").insert({ household_id: m.ctx.household.id, actor_user_id: m.ctx.userId, actor_member_id: m.ctx.member!.id, action: "device.fully_removed", entity_type: "device", entity_id: deviceId, details: {} });
  revalidatePath("/settings/devices"); revalidatePath("/settings/system");
  return { message: "Removed." };
}

const LABEL: Record<FullyCommand, string> = { getDeviceInfo: "Status refreshed", screenOn: "Screen turned on", screenOff: "Screen turned off", restartApp: "Fully is restarting", loadStartUrl: "Start page reloaded", toForeground: "Fully brought to the front", rebootDevice: "Reboot requested (works only on rooted, provisioned tablets)" };

/** Sends one command straight to the tablet's Fully Remote Admin (works even if the page is frozen). */
export async function fullyRemoteCommand(deviceId: string, cmd: string): Promise<Result> {
  const m = await managedDevice(deviceId);
  if (!m.ctx) return { error: m.error! };
  if (!FULLY_COMMANDS.includes(cmd as FullyCommand)) return { error: "Unknown command." };
  try {
    await runFullyRemote(m.admin, deviceId, cmd as FullyCommand);
  } catch (e) {
    return { error: e instanceof FullyRemoteError ? e.message : "The command failed." };
  } finally {
    revalidatePath("/settings/devices"); revalidatePath("/settings/system");
  }
  if (cmd !== "getDeviceInfo") await m.admin.from("audit_logs").insert({ household_id: m.ctx.household.id, actor_user_id: m.ctx.userId, actor_member_id: m.ctx.member!.id, action: "device.fully_command", entity_type: "device", entity_id: deviceId, details: { command: cmd } });
  return { message: LABEL[cmd as FullyCommand] };
}
