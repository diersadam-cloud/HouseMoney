"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { createUserClient } from "@/lib/supabase/server";
import { getContext } from "@/lib/session";
import { rateLimit } from "@/lib/security/rate-limit";

type Result<T = object> = { error?: string } & Partial<T>;
const friendly = (m: string) => (/Not allowed|row-level/.test(m) ? "You don't have permission to do that." : m);

const announcement = z.object({
  body: z.string().trim().min(1, "Type a message").max(500),
  targetAll: z.boolean(),
  deviceIds: z.array(z.uuid()).max(50),
  memberIds: z.array(z.uuid()).max(50),
  urgent: z.boolean().default(false),
  speak: z.boolean().default(true),
});

export async function sendAnnouncement(input: unknown): Promise<Result<{ id: string }>> {
  const ctx = await getContext();
  if (!ctx?.can("intercom", "create")) return { error: "You don't have permission to send announcements." };
  const v = announcement.safeParse(input);
  if (!v.success) return { error: v.error.issues[0]?.message ?? "Check the message." };
  if (!v.data.targetAll && !v.data.deviceIds.length && !v.data.memberIds.length) return { error: "Choose who should hear it." };
  if (!rateLimit(`intercom:${ctx.userId}`, 20, 60_000).ok) return { error: "Too many messages — wait a moment." };
  const supabase = await createUserClient();
  const { data, error } = await supabase.rpc("send_intercom_message", {
    p_household_id: ctx.household.id, p_body: v.data.body, p_target_all: v.data.targetAll, p_device_ids: v.data.deviceIds, p_member_ids: v.data.memberIds,
    p_priority: v.data.urgent ? "urgent" : "normal", p_speak: v.data.speak,
  });
  if (error) return { error: friendly(error.message) };
  revalidatePath("/intercom");
  return { id: data as string };
}

const REPLIES = ["On my way", "OK", "Give me 5 minutes", "Can't right now", "Need help"] as const;
export async function replyToMessage(messageId: string, reply: string): Promise<Result> {
  if (!z.uuid().safeParse(messageId).success || !(REPLIES as readonly string[]).includes(reply)) return { error: "Invalid reply." };
  const supabase = await createUserClient();
  const { error } = await supabase.rpc("reply_intercom_message", { p_message_id: messageId, p_reply: reply });
  return error ? { error: friendly(error.message) } : {};
}

const sdp = z.string().min(10).max(20000);

export async function startCall(deviceId: string, mode: "call" | "dropin", offer: string): Promise<Result<{ id: string }>> {
  const ctx = await getContext();
  if (!ctx?.can("intercom", "create")) return { error: "You don't have permission to call rooms." };
  if (!z.uuid().safeParse(deviceId).success || !sdp.safeParse(offer).success || !["call", "dropin"].includes(mode)) return { error: "Invalid call." };
  if (!rateLimit(`call:${ctx.userId}`, 10, 60_000).ok) return { error: "Too many calls — wait a moment." };
  const supabase = await createUserClient();
  const { data, error } = await supabase.rpc("start_intercom_call", { p_device_id: deviceId, p_mode: mode, p_offer: offer });
  return error ? { error: friendly(error.message) } : { id: data as string };
}

export async function answerCall(callId: string, answer: string): Promise<Result> {
  if (!z.uuid().safeParse(callId).success || !sdp.safeParse(answer).success) return { error: "Invalid answer." };
  const supabase = await createUserClient();
  const { error } = await supabase.rpc("answer_intercom_call", { p_call_id: callId, p_answer: answer });
  return error ? { error: friendly(error.message) } : {};
}

export async function endCall(callId: string, status: "ended" | "declined" | "missed" | "failed" = "ended"): Promise<Result> {
  if (!z.uuid().safeParse(callId).success) return { error: "Invalid call." };
  const supabase = await createUserClient();
  const { error } = await supabase.rpc("end_intercom_call", { p_call_id: callId, p_status: status });
  return error ? { error: friendly(error.message) } : {};
}

// ---------------------------------------------------------------------------
// Spoken announcements (tablets) and automatic announcement rules
// ---------------------------------------------------------------------------
const spokenSchema = z.object({
  text: z.string().trim().min(1, "Type what to say").max(500),
  priority: z.enum(["low", "normal", "high", "urgent"]).default("normal"),
  targetAll: z.boolean(),
  deviceIds: z.array(z.uuid()).max(50).default([]),
  rooms: z.array(z.string().trim().min(1).max(40)).max(20).default([]),
  scheduledFor: z.iso.datetime({ offset: true }).nullable().default(null),
  voice: z.string().trim().max(120).nullable().default(null),
  rate: z.number().min(0.5).max(2).nullable().default(null),
  chime: z.boolean().nullable().default(null),
  volume: z.number().int().min(0).max(100).nullable().default(null),
  dedupeKey: z.string().max(100).nullable().default(null),
});

export async function sendSpoken(input: unknown): Promise<Result<{ id: string }>> {
  const ctx = await getContext();
  if (!ctx?.can("intercom", "create")) return { error: "You don't have permission to make announcements." };
  const v = spokenSchema.safeParse(input);
  if (!v.success) return { error: v.error.issues[0]?.message ?? "Check the announcement." };
  if (!v.data.targetAll && !v.data.deviceIds.length && !v.data.rooms.length) return { error: "Choose where it should play." };
  if (!rateLimit(`spoken:${ctx.userId}`, 20, 60_000).ok) return { error: "Too many announcements — wait a moment." };
  const supabase = await createUserClient();
  const { data, error } = await supabase.rpc("send_spoken_announcement", {
    p_household_id: ctx.household.id, p_text: v.data.text, p_priority: v.data.priority, p_target_all: v.data.targetAll, p_device_ids: v.data.deviceIds, p_rooms: v.data.rooms,
    p_scheduled_for: v.data.scheduledFor ?? undefined, p_voice: v.data.voice ?? undefined, p_rate: v.data.rate ?? undefined, p_chime: v.data.chime ?? undefined, p_volume: v.data.volume ?? undefined, p_dedupe_key: v.data.dedupeKey ?? undefined,
  });
  if (error) return { error: friendly(error.message) };
  revalidatePath("/intercom/announcements");
  return { id: data as string };
}

export async function cancelSpoken(id: string): Promise<Result> {
  if (!z.uuid().safeParse(id).success) return { error: "Invalid announcement." };
  const supabase = await createUserClient();
  const { error } = await supabase.rpc("cancel_announcement", { p_id: id });
  if (error) return { error: friendly(error.message) };
  revalidatePath("/intercom/announcements");
  return {};
}

const ruleSchema = z.object({
  kind: z.enum(["bedtime", "meal", "chore", "maintenance", "event", "custom"]),
  label: z.string().trim().min(1, "Name the rule").max(60),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullable().default(null),
  minutesBefore: z.coerce.number().int().min(1).max(240).nullable().default(null),
  weekdays: z.array(z.number().int().min(0).max(6)).min(1, "Choose at least one day").max(7),
  text: z.string().trim().max(300).nullable().default(null),
  targetAll: z.boolean(),
  deviceIds: z.array(z.uuid()).max(50).default([]),
  rooms: z.array(z.string().trim().min(1).max(40)).max(20).default([]),
  priority: z.enum(["low", "normal", "high", "urgent"]).default("normal"),
}).refine((r) => (r.kind === "event" ? r.minutesBefore != null : r.time != null), { message: "Choose when it should play", path: ["time"] })
  .refine((r) => !["bedtime", "custom"].includes(r.kind) || (r.text ?? "").length > 0, { message: "Type what to say", path: ["text"] });

export async function saveRule(ruleId: string | null, input: unknown): Promise<Result> {
  const ctx = await getContext();
  if (!ctx?.can("intercom", "manage")) return { error: "Only administrators can set up automatic announcements." };
  const v = ruleSchema.safeParse(input);
  if (!v.success) return { error: v.error.issues[0]?.message ?? "Check the rule." };
  const row = { kind: v.data.kind, label: v.data.label, time: v.data.kind === "event" ? null : v.data.time, minutes_before: v.data.kind === "event" ? v.data.minutesBefore : null,
    weekdays: [...new Set(v.data.weekdays)].sort(), text: v.data.text || null, target_all: v.data.targetAll, target_device_ids: v.data.deviceIds, target_rooms: v.data.rooms, priority: v.data.priority };
  const supabase = await createUserClient();
  const { error } = ruleId
    ? await supabase.from("announcement_rules").update({ ...row, kind: undefined } as never).eq("id", ruleId)
    : await supabase.from("announcement_rules").insert({ household_id: ctx.household.id, ...row });
  if (error) return { error: friendly(error.message) };
  revalidatePath("/intercom/announcements");
  return {};
}

export async function setRuleActive(ruleId: string, active: boolean): Promise<Result> {
  if (!z.uuid().safeParse(ruleId).success) return { error: "Invalid rule." };
  const supabase = await createUserClient();
  const { data, error } = await supabase.from("announcement_rules").update({ active }).eq("id", ruleId).select("id");
  if (error || !data.length) return { error: error ? friendly(error.message) : "You can't change this rule." };
  revalidatePath("/intercom/announcements");
  return {};
}

export async function deleteRule(ruleId: string): Promise<Result> {
  if (!z.uuid().safeParse(ruleId).success) return { error: "Invalid rule." };
  const supabase = await createUserClient();
  const { data, error } = await supabase.from("announcement_rules").delete().eq("id", ruleId).select("id");
  if (error || !data.length) return { error: error ? friendly(error.message) : "You can't delete this rule." };
  revalidatePath("/intercom/announcements");
  return {};
}
