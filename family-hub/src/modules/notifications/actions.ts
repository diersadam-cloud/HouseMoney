"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { createUserClient } from "@/lib/supabase/server";
import { getContext } from "@/lib/session";

export async function markNotificationRead(id: string) {
  if (!z.uuid().safeParse(id).success) return { error: "Bad id" };
  const ctx = await getContext();
  if (!ctx?.can("notifications", "edit")) return { error: "Not allowed" };
  const supabase = await createUserClient();
  const { error } = await supabase.from("notifications").update({ read_at: new Date().toISOString() }).eq("id", id);
  revalidatePath("/", "layout");
  return error ? { error: error.message } : {};
}
