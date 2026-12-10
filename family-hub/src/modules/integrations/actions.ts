"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { getContext } from "@/lib/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { createUserClient } from "@/lib/supabase/server";
import { applyExternalEvents } from "@/lib/integrations/apply";
import { parseIcs } from "@/lib/integrations/ics";

type Result = { error?: string; message?: string };
const ICS_MAX_BYTES = 5 * 1024 * 1024;

const importSchema = z.object({
  calendarId: z.string().trim(), // existing calendar id, or "new"
  name: z.string().trim().max(80).default(""),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#3a5f86"),
  visibility: z.enum(["household", "adults", "private"]).default("household"),
});

/**
 * Imports events from an .ics file (exported from another calendar app, a school website, etc.)
 * into a local calendar. This replaces live feed subscriptions, which needed the internet.
 * Importing the same file again updates events instead of duplicating them (matched by UID).
 */
export async function importIcsFile(form: FormData): Promise<Result> {
  const ctx = await getContext();
  if (!ctx?.member || ctx.isDevice || !ctx.can("calendar", "create")) return { error: "You don't have permission to import calendars." };
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Choose an .ics file." };
  if (file.size > ICS_MAX_BYTES) return { error: "The file is larger than 5 MB." };
  const v = importSchema.safeParse({ calendarId: form.get("calendarId"), name: form.get("name") ?? undefined, color: form.get("color") ?? undefined, visibility: form.get("visibility") ?? undefined });
  if (!v.success) return { error: "Check the calendar details." };
  const text = await file.text();
  if (!/BEGIN:VCALENDAR/i.test(text)) return { error: "That isn't an iCalendar (.ics) file." };
  const parsed = parseIcs(text, ctx.household.timezone);
  if (!parsed.events.length) return { error: "The file has no events." };

  const supabase = await createUserClient();
  let cal: { id: string; household_id: string } | null = null;
  if (v.data.calendarId === "new") {
    const name = v.data.name || parsed.calendarName || file.name.replace(/\.ics$/i, "") || "Imported";
    const { data, error } = await supabase.from("calendars").insert({
      household_id: ctx.household.id, name: name.slice(0, 80), color: v.data.color, kind: "other", visibility: v.data.visibility,
      owner_member_id: v.data.visibility === "private" ? ctx.member.id : null,
    }).select("id,household_id").single();
    if (error || !data) return { error: /row-level|permission/i.test(error?.message ?? "") ? "You can't create that calendar." : "Could not create the calendar." };
    cal = data;
  } else {
    if (!z.uuid().safeParse(v.data.calendarId).success) return { error: "Choose a calendar." };
    // Read as the caller: RLS decides whether they can see (and so write to) this calendar.
    const { data } = await supabase.from("calendars").select("id,household_id,read_only").eq("id", v.data.calendarId).eq("household_id", ctx.household.id).maybeSingle();
    if (!data || data.read_only) return { error: "You can't add events to that calendar." };
    cal = data;
  }
  const admin = createAdminClient();
  const stats = await applyExternalEvents(admin, cal, parsed.events, { full: false });
  await admin.from("audit_logs").insert({ household_id: ctx.household.id, actor_user_id: ctx.userId, actor_member_id: ctx.member.id, action: "calendar.imported", entity_type: "calendar", entity_id: cal.id, details: { file: file.name.slice(0, 120), created: stats.created, updated: stats.updated } });
  revalidatePath("/", "layout");
  const parts = [`${stats.created} added`, stats.updated ? `${stats.updated} updated` : "", stats.skipped ? `${stats.skipped} skipped` : ""].filter(Boolean).join(", ");
  return { message: `Imported: ${parts}.${stats.unsupported ? ` ${stats.unsupported} repeating event(s) use a rule Family Hub can't repeat exactly; check them.` : ""}${parsed.warnings.length ? ` Note: ${parsed.warnings[0]}` : ""}` };
}

/** Removes the Home Assistant connection (token and device list). The UI asks for confirmation. */
export async function disconnectIntegration(integrationId: string, confirm: string): Promise<Result> {
  const ctx = await getContext();
  if (!ctx?.member || !ctx.can("integrations", "manage")) return { error: "Only household admins can do that." };
  if (confirm !== "DISCONNECT") return { error: "Confirmation required." };
  if (!z.uuid().safeParse(integrationId).success) return { error: "Not found." };
  const admin = createAdminClient();
  const { data: integ } = await admin.from("integrations").select("id,provider").eq("id", integrationId).eq("household_id", ctx.household.id).maybeSingle();
  if (!integ) return { error: "Not found." };
  const { error } = await admin.from("integrations").delete().eq("id", integ.id);
  if (error) return { error: error.message };
  await admin.from("audit_logs").insert({ household_id: ctx.household.id, actor_user_id: ctx.userId, actor_member_id: ctx.member.id, action: "integration.disconnected", entity_type: "integration", entity_id: integ.id, details: { provider: integ.provider } });
  revalidatePath("/", "layout");
  return { message: "Disconnected." };
}
