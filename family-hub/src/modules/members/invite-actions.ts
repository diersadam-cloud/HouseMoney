"use server";
import { redirect } from "next/navigation";
import { createUserClient } from "@/lib/supabase/server";

export async function acceptInvite(token: string, displayName: string) {
  if (!/^[0-9a-f]{48}$/.test(token)) return { error: "Invalid invitation." };
  const supabase = await createUserClient();
  const { error } = await supabase.rpc("accept_invitation", { p_token: token, p_display_name: displayName.slice(0, 60) });
  if (error) return { error: error.message };
  redirect("/home");
}
