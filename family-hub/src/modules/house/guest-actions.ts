"use server";
import { z } from "zod";
import { createHash, randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { getContext } from "@/lib/session";
import { createUserClient } from "@/lib/supabase/server";
import { env } from "@/lib/env";

type Result<T = object> = { error?: string } & Partial<T>;

const infoSchema = z.object({
  contacts: z.array(z.object({ name: z.string().trim().min(1).max(60), relation: z.string().trim().max(40).default(""), phone: z.string().trim().min(3).max(30).regex(/^[+\d\s().-]+$/, "Phone numbers can use digits, spaces and + ( ) - .") })).max(10),
  wifiName: z.string().trim().max(64).nullable().default(null),
  wifiPassword: z.string().max(128).nullable().default(null),
  bedtimes: z.record(z.uuid(), z.string().trim().max(20)),
  notes: z.string().trim().max(4000).nullable().default(null),
});

export async function saveHouseInfo(input: unknown): Promise<Result> {
  const ctx = await getContext();
  if (!ctx?.can("home", "edit")) return { error: "Only adults can change house info." };
  const v = infoSchema.safeParse(input);
  if (!v.success) return { error: v.error.issues[0]?.message ?? "Check the details." };
  const supabase = await createUserClient();
  const { error } = await supabase.from("house_info").upsert({
    household_id: ctx.household.id, emergency_contacts: v.data.contacts, wifi_name: v.data.wifiName || null, wifi_password: v.data.wifiPassword || null,
    bedtimes: Object.fromEntries(Object.entries(v.data.bedtimes).filter(([, t]) => t)), notes: v.data.notes || null,
  });
  if (error) return { error: error.message };
  revalidatePath("/settings/guests");
  return {};
}

const passSchema = z.object({
  label: z.string().trim().min(1, "Who is it for?").max(60),
  hours: z.coerce.number().int().min(1).max(168),
  include: z.object({ contacts: z.boolean(), kids: z.boolean(), wifi: z.boolean(), notes: z.boolean(), schedule: z.boolean(), meals: z.boolean() }),
});

/** Creates a guest pass and returns its link once. Only the token's hash is stored. */
export async function createGuestPass(input: unknown): Promise<Result<{ url: string }>> {
  const ctx = await getContext();
  if (!ctx?.can("home", "edit") || !ctx.member) return { error: "Only adults can create guest passes." };
  const v = passSchema.safeParse(input);
  if (!v.success) return { error: v.error.issues[0]?.message ?? "Check the pass." };
  const token = randomBytes(24).toString("base64url");
  const supabase = await createUserClient();
  const { error } = await supabase.rpc("create_guest_pass", { p_household_id: ctx.household.id, p_label: v.data.label, p_hours: v.data.hours, p_include: v.data.include as never, p_token_hash: createHash("sha256").update(token).digest("hex") });
  if (error) return { error: error.message };
  revalidatePath("/settings/guests");
  return { url: `${env().NEXT_PUBLIC_APP_URL}/guest/${token}` };
}

export async function revokeGuestPass(id: string): Promise<Result> {
  if (!z.uuid().safeParse(id).success) return { error: "Invalid pass." };
  const supabase = await createUserClient();
  const { error } = await supabase.rpc("revoke_guest_pass", { p_id: id });
  if (error) return { error: /Not allowed/.test(error.message) ? "You can't change this pass." : error.message };
  revalidatePath("/settings/guests");
  return {};
}
