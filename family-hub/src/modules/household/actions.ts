"use server";
import { z } from "zod";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createUserClient } from "@/lib/supabase/server";
import { getContext, getUserId } from "@/lib/session";
import { isValidTimeZone } from "@/lib/calendar/recurrence";
import { geocode } from "@/lib/weather/geocode";
import { householdSettingsSchema, parseHouseholdSettings } from "@/lib/settings";
import type { FormState } from "@/modules/auth/actions";

const issues = (e: z.ZodError) => Object.fromEntries(e.issues.map((i) => [String(i.path[0]), i.message]));

const basics = z.object({
  name: z.string().trim().min(1, "Name your household").max(80),
  ownerName: z.string().trim().min(1, "Add your name").max(60).optional(),
  timezone: z.string().refine(isValidTimeZone, "Choose a valid time zone"),
  units: z.enum(["imperial", "metric"]),
});

export async function saveBasics(_: FormState, form: FormData): Promise<FormState> {
  if (!(await getUserId())) redirect("/login");
  const parsed = basics.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { fieldErrors: issues(parsed.error) };
  const supabase = await createUserClient();
  const ctx = await getContext();
  if (!ctx) {
    if (!parsed.data.ownerName) return { fieldErrors: { ownerName: "Add your name" } };
    const { data: id, error } = await supabase.rpc("create_household", { p_name: parsed.data.name, p_timezone: parsed.data.timezone, p_owner_name: parsed.data.ownerName });
    if (error || !id) return { error: error?.message ?? "Could not create the household" };
    await supabase.from("households").update({ units: parsed.data.units }).eq("id", id);
  } else {
    if (!ctx.can("settings", "manage")) return { error: "Only administrators can change household settings." };
    const { error } = await supabase.from("households").update({ name: parsed.data.name, timezone: parsed.data.timezone, units: parsed.data.units }).eq("id", ctx.household.id);
    if (error) return { error: error.message };
    if (parsed.data.ownerName && ctx.member) await supabase.from("members").update({ display_name: parsed.data.ownerName }).eq("id", ctx.member.id);
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

const location = z.object({
  city: z.string().trim().max(100).optional().default(""),
  region: z.string().trim().max(100).optional().default(""),
  postalCode: z.string().trim().max(20).optional().default(""),
  country: z.string().trim().toUpperCase().regex(/^([A-Z]{2})?$/, "Use a 2-letter country code").optional().default(""),
  addressLine: z.string().trim().max(200).optional().default(""),
});

export async function saveLocation(_: FormState, form: FormData): Promise<FormState> {
  const ctx = await getContext();
  if (!ctx?.can("settings", "manage")) return { error: "Only administrators can change household settings." };
  const parsed = location.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { fieldErrors: issues(parsed.error) };
  const v = parsed.data;
  let latitude: number | null = null;
  let longitude: number | null = null;
  let message: string | undefined;
  const query = v.city || v.postalCode;
  if (query) {
    const { result, error } = await geocode(query, v.country || undefined);
    if (result) {
      latitude = result.latitude;
      longitude = result.longitude;
      message = `Weather location set to ${result.name}${result.admin1 ? `, ${result.admin1}` : ""}.`;
    } else {
      message = error ? `Saved. We couldn't reach the location service (${error}); weather will start once it's reachable — re-save this step later.` : "Saved, but we couldn't find that place. Check the city name for weather.";
    }
  }
  const supabase = await createUserClient();
  const { error } = await supabase
    .from("households")
    .update({ city: v.city || null, region: v.region || null, postal_code: v.postalCode || null, country: v.country || null, address_line: v.addressLine || null, latitude, longitude })
    .eq("id", ctx.household.id);
  if (error) return { error: error.message };
  revalidatePath("/", "layout");
  return { ok: true, message };
}

export async function saveSettings(patch: unknown): Promise<{ error?: string }> {
  const ctx = await getContext();
  if (!ctx?.can("settings", "manage")) return { error: "Only administrators can change household settings." };
  const current = parseHouseholdSettings(ctx.household.settings);
  const merged = householdSettingsSchema.safeParse(deepMerge(current, patch));
  if (!merged.success) return { error: "Those settings aren't valid." };
  const supabase = await createUserClient();
  const { error } = await supabase.from("households").update({ settings: merged.data }).eq("id", ctx.household.id);
  if (error) return { error: error.message };
  revalidatePath("/", "layout");
  return {};
}

function deepMerge(a: unknown, b: unknown): unknown {
  if (b === undefined) return a;
  if (a && b && typeof a === "object" && typeof b === "object" && !Array.isArray(a) && !Array.isArray(b)) {
    const out: Record<string, unknown> = { ...(a as Record<string, unknown>) };
    for (const [k, v] of Object.entries(b as Record<string, unknown>)) out[k] = deepMerge(out[k], v);
    return out;
  }
  return b;
}

export async function finishOnboarding() {
  const ctx = await getContext();
  if (!ctx) redirect("/onboarding");
  const supabase = await createUserClient();
  await supabase.rpc("complete_onboarding", { p_household_id: ctx.household.id });
  revalidatePath("/", "layout");
  redirect("/home?welcome=1");
}
