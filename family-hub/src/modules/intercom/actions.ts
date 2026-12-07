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
