"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { getContext } from "@/lib/session";
import { assistantConfigured } from "@/lib/env";
import { ask, decide, type AssistantReply } from "@/lib/assistant/service";

type Result = { error?: string } & Partial<AssistantReply>;

async function guard() {
  const ctx = await getContext();
  if (!ctx?.member || ctx.isDevice || !ctx.can("assistant", "create")) return { ctx: null, error: "You don't have permission to use the assistant." };
  if (!assistantConfigured()) return { ctx: null, error: "The assistant isn't set up on this server yet." };
  return { ctx, error: null };
}

export async function sendToAssistant(conversationId: string | null, text: string): Promise<Result> {
  const { ctx, error } = await guard();
  if (!ctx) return { error: error! };
  const v = z.object({ id: z.uuid().nullable(), text: z.string().trim().min(1, "Type a message").max(4000) }).safeParse({ id: conversationId, text });
  if (!v.success) return { error: v.error.issues[0]?.message ?? "Invalid message." };
  try { const r = await ask(ctx, v.data.id, v.data.text); revalidatePath("/assistant"); return r; } catch (e) { return { error: (e as Error).message }; }
}

export async function answerAssistant(conversationId: string, approve: boolean): Promise<Result> {
  const { ctx, error } = await guard();
  if (!ctx) return { error: error! };
  if (!z.uuid().safeParse(conversationId).success) return { error: "Invalid conversation." };
  try { const r = await decide(ctx, conversationId, approve); revalidatePath("/assistant"); revalidatePath("/lists"); revalidatePath("/calendar"); revalidatePath("/chores"); return r; } catch (e) { return { error: (e as Error).message }; }
}
