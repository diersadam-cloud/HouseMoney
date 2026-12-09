"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { createUserClient } from "@/lib/supabase/server";
import { getContext } from "@/lib/session";
import { PUSH_CATEGORIES } from "@/lib/push/deliver";

type Result<T = object> = { error?: string } & Partial<T>;
const friendly = (m: string) => (/row-level|permission denied|^Not allowed$/i.test(m) ? "You don't have permission to do that." : m);

const subSchema = z.object({
  endpoint: z.url().startsWith("https://").max(1000),
  keys: z.object({ p256dh: z.string().min(10).max(200), auth: z.string().min(8).max(100) }),
  userAgent: z.string().max(400).default(""),
});

export async function savePushSubscription(input: unknown): Promise<Result<{ id: string }>> {
  const ctx = await getContext();
  if (!ctx?.member || ctx.isDevice) return { error: "Sign in with your own account to get notifications on this device." };
  const v = subSchema.safeParse(input);
  if (!v.success) return { error: "This browser returned an invalid subscription." };
  const supabase = await createUserClient();
  const { data, error } = await supabase.rpc("save_push_subscription", { p_household_id: ctx.household.id, p_endpoint: v.data.endpoint, p_p256dh: v.data.keys.p256dh, p_auth: v.data.keys.auth, p_user_agent: v.data.userAgent });
  if (error) return { error: friendly(error.message) };
  revalidatePath("/settings/notifications");
  return { id: data as string };
}

export async function removePushSubscription(id: string): Promise<Result> {
  if (!z.uuid().safeParse(id).success) return { error: "Invalid device." };
  const supabase = await createUserClient();
  const { error } = await supabase.from("push_subscriptions").delete().eq("id", id);
  if (error) return { error: friendly(error.message) };
  revalidatePath("/settings/notifications");
  return {};
}

export async function setPushCategories(id: string, categories: string[]): Promise<Result> {
  const keys = Object.keys(PUSH_CATEGORIES);
  if (!z.uuid().safeParse(id).success || !categories.every((c) => keys.includes(c))) return { error: "Invalid request." };
  const supabase = await createUserClient();
  const { data, error } = await supabase.from("push_subscriptions").update({ categories: [...new Set([...categories, "test"])] }).eq("id", id).select("id");
  if (error) return { error: friendly(error.message) };
  if (!data.length) return { error: "Device not found." };
  revalidatePath("/settings/notifications");
  return {};
}

export async function sendTestPush(): Promise<Result> {
  const ctx = await getContext();
  if (!ctx?.member || ctx.isDevice) return { error: "Sign in with your own account first." };
  const supabase = await createUserClient();
  const { error } = await supabase.rpc("send_test_notification", { p_household_id: ctx.household.id });
  if (error) return { error: friendly(error.message) };
  return {};
}
