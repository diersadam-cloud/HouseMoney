"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { getContext } from "@/lib/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { GoogleCalendarClient, GoogleError, revokeTokens } from "@/lib/integrations/google/client";
import { applyExternalEvents } from "@/lib/integrations/apply";
import { parseIcs } from "@/lib/integrations/ics";
import { fetchIcs, PermanentSyncError, storeFeedUrl, validateFeedUrl } from "@/lib/integrations/sync";

type Result = { error?: string; message?: string };

/** Loads an integration the caller may manage (owner of the connection, or an admin). */
async function manageable(id: string) {
  const ctx = await getContext();
  if (!ctx?.member) return { ctx: null, integ: null };
  const admin = createAdminClient();
  const { data: integ } = await admin.from("integrations").select("*").eq("id", id).eq("household_id", ctx.household.id).maybeSingle();
  if (!integ) return { ctx, integ: null };
  const allowed = ctx.can("integrations", "manage") || (integ.member_id === ctx.member.id && ctx.can("integrations", "create"));
  return { ctx, integ: allowed ? integ : null };
}

const icsSchema = z.object({
  url: z.string().trim().min(8).max(2000),
  name: z.string().trim().min(1).max(80),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  visibility: z.enum(["household", "adults", "private"]),
});

/** Subscribes to an ICS feed after fetching and parsing it live (nothing is saved if that fails). */
export async function addIcsSubscription(input: unknown): Promise<Result> {
  const ctx = await getContext();
  if (!ctx?.member || !ctx.can("integrations", "create")) return { error: "You don't have permission to add calendars." };
  const v = icsSchema.safeParse(input);
  if (!v.success) return { error: "Enter the feed link and a name." };
  if (v.data.visibility !== "private" && !ctx.can("calendar", "create")) return { error: "You can only add a private feed." };
  let parsed;
  try {
    const url = validateFeedUrl(v.data.url).toString();
    parsed = parseIcs(await fetchIcs(url), ctx.household.timezone);
    v.data.url = url;
  } catch (e) {
    return { error: e instanceof PermanentSyncError ? e.message : `Couldn't load the feed: ${(e as Error).message}` };
  }
  const admin = createAdminClient();
  const host = new URL(v.data.url).host;
  const { data: integ, error } = await admin.from("integrations").insert({
    household_id: ctx.household.id, provider: "ics", member_id: ctx.member.id, display_name: v.data.name, account_label: host, status: "connected", config: { host },
  }).select("id").single();
  if (error || !integ) return { error: "Could not save the subscription." };
  try {
    await storeFeedUrl(admin, integ.id, v.data.url);
    const { data: cal, error: ce } = await admin.from("calendars").insert({
      household_id: ctx.household.id, name: v.data.name, color: v.data.color, kind: "other", visibility: v.data.visibility,
      owner_member_id: v.data.visibility === "private" ? ctx.member.id : null, source: "ics", integration_id: integ.id, external_id: host, read_only: true,
    }).select("id,household_id").single();
    if (ce || !cal) throw ce ?? new Error("calendar insert failed");
    const stats = await applyExternalEvents(admin, cal, parsed.events, { full: true });
    const now = new Date().toISOString();
    await admin.from("calendars").update({ last_synced_at: now }).eq("id", cal.id);
    await admin.from("integrations").update({ last_success_at: now }).eq("id", integ.id);
    await admin.from("audit_logs").insert({ household_id: ctx.household.id, actor_user_id: ctx.userId, actor_member_id: ctx.member.id, action: "integration.connected", entity_type: "integration", entity_id: integ.id, details: { provider: "ics", host } });
    revalidatePath("/", "layout");
    return { message: `Subscribed — ${stats.created} event${stats.created === 1 ? "" : "s"} imported.${parsed.warnings.length ? ` Note: ${parsed.warnings[0]}` : ""}` };
  } catch (e) {
    await admin.from("integrations").delete().eq("id", integ.id); // roll back the partial subscription
    return { error: `Could not save the subscription: ${(e as Error).message}` };
  }
}

export async function listGoogleCalendars(integrationId: string): Promise<{ error?: string; calendars?: { id: string; name: string; color: string; writable: boolean; primary: boolean; selected: boolean }[] }> {
  const { integ } = await manageable(integrationId);
  if (!integ || integ.provider !== "google_calendar") return { error: "Not found." };
  const admin = createAdminClient();
  try {
    const [list, { data: existing }] = await Promise.all([
      new GoogleCalendarClient(admin, integ.id).listCalendars(),
      admin.from("calendars").select("external_id").eq("integration_id", integ.id),
    ]);
    const chosen = new Set((existing ?? []).map((c) => c.external_id));
    return {
      calendars: (list.items ?? []).map((c) => ({ id: c.id, name: c.summary, color: /^#[0-9a-f]{6}$/i.test(c.backgroundColor ?? "") ? c.backgroundColor! : "#3a5f86", writable: c.accessRole === "owner" || c.accessRole === "writer", primary: Boolean(c.primary), selected: chosen.has(c.id) })),
    };
  } catch (e) {
    if (e instanceof GoogleError && e.authExpired) await admin.from("integrations").update({ status: "auth_expired", last_error: e.message }).eq("id", integ.id);
    return { error: (e as Error).message };
  }
}

const selection = z.array(z.object({
  id: z.string().min(1).max(500),
  name: z.string().trim().min(1).max(80),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  visibility: z.enum(["household", "adults", "private"]),
  twoWay: z.boolean(),
})).max(50);

/** Adds newly selected Google calendars and queues an immediate sync. Unselecting is done by deleting the calendar. */
export async function saveGoogleSelection(integrationId: string, input: unknown): Promise<Result> {
  const { ctx, integ } = await manageable(integrationId);
  if (!ctx?.member || !integ) return { error: "Not found." };
  const v = selection.safeParse(input);
  if (!v.success) return { error: "Invalid selection." };
  const admin = createAdminClient();
  const { data: existing } = await admin.from("calendars").select("external_id").eq("integration_id", integ.id);
  const have = new Set((existing ?? []).map((c) => c.external_id));
  const rows = v.data.filter((c) => !have.has(c.id)).map((c) => ({
    household_id: ctx.household.id, name: c.name, color: c.color, kind: "other", visibility: c.visibility,
    owner_member_id: c.visibility === "private" || c.visibility === "adults" ? ctx.member!.id : null,
    source: "google", integration_id: integ.id, external_id: c.id, read_only: !c.twoWay,
  }));
  if (rows.some((r) => r.visibility !== "private") && !ctx.can("calendar", "create")) return { error: "You can only add Google calendars as private." };
  if (rows.length) {
    const { error } = await admin.from("calendars").insert(rows);
    if (error) return { error: error.message };
  }
  await admin.from("jobs").insert({ household_id: ctx.household.id, kind: "calendar.sync", payload: { integration_id: integ.id }, idempotency_key: `calendar.sync:${integ.id}:manual:${Date.now()}` });
  revalidatePath("/", "layout");
  return { message: rows.length ? `Added ${rows.length} calendar${rows.length === 1 ? "" : "s"}. The first sync starts within a minute.` : "No new calendars selected." };
}

export async function syncNow(integrationId: string): Promise<Result> {
  const { ctx, integ } = await manageable(integrationId);
  if (!ctx || !integ) return { error: "Not found." };
  const { error } = await createAdminClient().from("jobs").insert({ household_id: ctx.household.id, kind: "calendar.sync", payload: { integration_id: integ.id }, idempotency_key: `calendar.sync:${integ.id}:manual:${Math.floor(Date.now() / 30_000)}` });
  revalidatePath("/settings/integrations");
  return error && error.code !== "23505" ? { error: error.message } : { message: "Sync queued. It runs on the worker's next tick." };
}

/**
 * Disconnects an integration: revokes tokens at the provider, deletes stored secrets,
 * and removes Family Hub's synced copies (the source calendar is untouched). The UI
 * requires explicit confirmation before calling this.
 */
export async function disconnectIntegration(integrationId: string, confirm: string): Promise<Result> {
  const { ctx, integ } = await manageable(integrationId);
  if (!ctx?.member || !integ) return { error: "Not found." };
  if (confirm !== "DISCONNECT") return { error: "Confirmation required." };
  const admin = createAdminClient();
  if (integ.provider === "google_calendar") await revokeTokens(admin, integ.id);
  const { error } = await admin.from("integrations").delete().eq("id", integ.id);
  if (error) return { error: error.message };
  await admin.from("audit_logs").insert({ household_id: ctx.household.id, actor_user_id: ctx.userId, actor_member_id: ctx.member.id, action: "integration.disconnected", entity_type: "integration", entity_id: integ.id, details: { provider: integ.provider } });
  revalidatePath("/", "layout");
  return { message: "Disconnected." };
}

