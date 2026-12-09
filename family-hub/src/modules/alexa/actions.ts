"use server";
import { z } from "zod";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getContext } from "@/lib/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { createUserClient } from "@/lib/supabase/server";
import { alexaConfig, issueCode, redirectAllowed } from "@/lib/alexa/oauth";

/** The signed-in person approves linking Alexa: issues a single-use code and returns to Amazon. */
export async function approveAlexa(form: FormData) {
  const cfg = alexaConfig();
  const ctx = await getContext();
  const redirectUri = String(form.get("redirect_uri") ?? ""), state = String(form.get("state") ?? "");
  if (!cfg || !ctx?.member?.user_id || ctx.isDevice || String(form.get("client_id")) !== cfg.clientId || !redirectAllowed(cfg, redirectUri) || state.length > 500) {
    redirect("/settings/integrations?alexa=error");
  }
  const target = new URL(redirectUri);
  if (form.get("decision") !== "allow") {
    target.searchParams.set("error", "access_denied");
  } else {
    const code = await issueCode(createAdminClient(), { householdId: ctx!.household.id, memberId: ctx!.member!.id, userId: ctx!.member!.user_id!, redirectUri });
    target.searchParams.set("code", code);
  }
  if (state) target.searchParams.set("state", state);
  redirect(target.toString());
}

export async function revokeAlexa(linkId: string): Promise<{ error?: string }> {
  if (!z.uuid().safeParse(linkId).success) return { error: "Invalid link." };
  const supabase = await createUserClient();
  const { error } = await supabase.rpc("revoke_alexa_link", { p_link_id: linkId });
  if (error) return { error: /Not allowed/.test(error.message) ? "You can't remove this link." : error.message };
  revalidatePath("/settings/integrations");
  return {};
}
