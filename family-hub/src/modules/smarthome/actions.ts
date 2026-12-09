"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { getContext } from "@/lib/session";
import { createAdminClient } from "@/lib/supabase/admin";
import { createUserClient } from "@/lib/supabase/server";
import { isAdultRole } from "@/lib/permissions/defaults";
import { HaError, HomeAssistantClient, normalizeBaseUrl } from "@/lib/smarthome/client";
import { loadHaConnection, markHa, storeHaSecret } from "@/lib/smarthome/connection";
import { ADULT_OPS, SENSITIVE_DOMAINS, SUPPORTED_DOMAINS, describeState, domainOf, pickAttributes, serviceCall, type SmartOp } from "@/lib/smarthome/ops";

type Result<T = object> = { error?: string; message?: string } & Partial<T>;
const friendly = (m: string) => (/row-level|permission denied/i.test(m) ? "You don't have permission to do that." : m);
const refresh = () => { revalidatePath("/smart-home"); revalidatePath("/settings/integrations"); };
const errMsg = (e: unknown) => (e instanceof HaError ? e.message : "Something went wrong talking to Home Assistant.");

const connectSchema = z.object({ url: z.string().trim().min(8).max(500), token: z.string().trim().min(20, "Paste the long-lived access token").max(1000), name: z.string().trim().min(1).max(80).default("Home Assistant") });

/** Checks the address and token live, then saves them encrypted. Replaces an existing connection's credentials. */
export async function connectHomeAssistant(input: unknown): Promise<Result> {
  const ctx = await getContext();
  if (!ctx?.member || ctx.isDevice || !ctx.can("integrations", "manage")) return { error: "Only household admins can connect Home Assistant." };
  const v = connectSchema.safeParse(input);
  if (!v.success) return { error: v.error.issues[0]?.message ?? "Enter the address and token." };
  let url: string;
  try {
    url = normalizeBaseUrl(v.data.url);
    await new HomeAssistantClient(url, v.data.token).check();
  } catch (e) { return { error: errMsg(e) }; }
  const admin = createAdminClient();
  const host = new URL(url).host;
  const existing = await admin.from("integrations").select("id").eq("household_id", ctx.household.id).eq("provider", "home_assistant").limit(1).maybeSingle();
  let id = existing.data?.id;
  if (id) {
    await admin.from("integrations").update({ display_name: v.data.name, account_label: host, config: { host } }).eq("id", id);
  } else {
    const { data, error } = await admin.from("integrations").insert({ household_id: ctx.household.id, provider: "home_assistant", member_id: ctx.member.id, display_name: v.data.name, account_label: host, status: "connected", config: { host } }).select("id").single();
    if (error || !data) return { error: "Could not save the connection." };
    id = data.id;
  }
  try { await storeHaSecret(admin, id, url, v.data.token); } catch { if (!existing.data) await admin.from("integrations").delete().eq("id", id); return { error: "Could not save the token." }; }
  await markHa(admin, ctx.household.id, id, true, "API running");
  await admin.from("audit_logs").insert({ household_id: ctx.household.id, actor_user_id: ctx.userId, actor_member_id: ctx.member.id, action: existing.data ? "integration.reconnected" : "integration.connected", entity_type: "integration", entity_id: id, details: { provider: "home_assistant", host } });
  refresh();
  return { message: "Connected to Home Assistant. Now choose which devices to show." };
}

/** Everything Home Assistant reports, for the admin's picker (supported kinds first). */
export async function listHaEntities(): Promise<Result<{ entities: { entityId: string; name: string; state: string; supported: boolean }[] }>> {
  const ctx = await getContext();
  if (!ctx?.can("integrations", "manage")) return { error: "Only household admins can choose devices." };
  const admin = createAdminClient();
  try {
    const conn = await loadHaConnection(admin, ctx.household.id);
    if (!conn) return { error: "Connect Home Assistant first." };
    const states = await conn.client.states();
    const entities = states.map((s) => ({ entityId: s.entity_id, name: typeof s.attributes.friendly_name === "string" ? s.attributes.friendly_name : s.entity_id, state: describeState(s.entity_id, s.state, s.attributes), supported: SUPPORTED_DOMAINS.includes(domainOf(s.entity_id)) }))
      .sort((a, b) => Number(b.supported) - Number(a.supported) || a.entityId.localeCompare(b.entityId));
    return { entities };
  } catch (e) { return { error: errMsg(e) }; }
}

const addSchema = z.array(z.object({ entityId: z.string().regex(/^[a-z_]+\.[a-z0-9_]+$/).max(255), name: z.string().trim().min(1).max(80) })).min(1).max(200);

export async function addSmartEntities(input: unknown): Promise<Result> {
  const ctx = await getContext();
  if (!ctx?.can("integrations", "manage")) return { error: "Only household admins can choose devices." };
  const v = addSchema.safeParse(input);
  if (!v.success) return { error: "Choose at least one device." };
  const admin = createAdminClient();
  const conn = await loadHaConnection(admin, ctx.household.id).catch(() => null);
  if (!conn) return { error: "Connect Home Assistant first." };
  const supabase = await createUserClient();
  const { data: last } = await supabase.from("smart_entities").select("position").eq("household_id", ctx.household.id).order("position", { ascending: false }).limit(1).maybeSingle();
  let pos = (last?.position ?? 0) + 1;
  const rows = v.data.map((e) => ({ household_id: ctx.household.id, integration_id: conn.integrationId, entity_id: e.entityId, name: e.name, adults_only: SENSITIVE_DOMAINS.includes(domainOf(e.entityId)), position: pos++ }));
  const { error } = await supabase.from("smart_entities").upsert(rows, { onConflict: "household_id,entity_id", ignoreDuplicates: true });
  if (error) return { error: friendly(error.message) };
  refresh();
  return { message: `Added ${rows.length} ${rows.length === 1 ? "device" : "devices"}.` };
}

const editSchema = z.object({ name: z.string().trim().min(1).max(80), room: z.string().trim().max(60).transform((s) => s || null), adultsOnly: z.boolean() });

export async function updateSmartEntity(id: string, input: unknown): Promise<Result> {
  const v = editSchema.safeParse(input);
  if (!z.uuid().safeParse(id).success || !v.success) return { error: "Check the name and room." };
  const supabase = await createUserClient();
  const { data, error } = await supabase.from("smart_entities").update({ name: v.data.name, room: v.data.room, adults_only: v.data.adultsOnly }).eq("id", id).select("id");
  if (error) return { error: friendly(error.message) };
  if (!data.length) return { error: "You can't change this device." };
  refresh();
  return {};
}

export async function removeSmartEntity(id: string): Promise<Result> {
  if (!z.uuid().safeParse(id).success) return { error: "Invalid device." };
  const supabase = await createUserClient();
  const { data, error } = await supabase.from("smart_entities").delete().eq("id", id).select("id");
  if (error) return { error: friendly(error.message) };
  if (!data.length) return { error: "You can't remove this device." };
  refresh();
  return {};
}

const opSchema = z.enum(["on", "off", "toggle", "activate", "lock", "unlock", "open", "close", "stop", "set_temperature", "play_pause"]);

/** Runs one allowed operation. RLS decides which entities the caller can see; unlocking and opening need an adult. */
export async function controlSmartEntity(id: string, op: string, value?: number): Promise<Result<{ state: string }>> {
  const ctx = await getContext();
  if (!ctx?.can("smarthome", "edit")) return { error: "You don't have permission to control devices." };
  const o = opSchema.safeParse(op);
  if (!z.uuid().safeParse(id).success || !o.success) return { error: "Invalid request." };
  const supabase = await createUserClient();
  const { data: ent } = await supabase.from("smart_entities").select("id,entity_id,name,household_id").eq("id", id).maybeSingle();
  if (!ent) return { error: "Device not found." };
  if (ADULT_OPS.includes(o.data as SmartOp) && !isAdultRole(ctx.role)) return { error: "Only adults can do that." };
  const call = serviceCall(ent.entity_id, o.data as SmartOp, value);
  if ("error" in call) return { error: call.error };
  const admin = createAdminClient();
  let conn;
  try { conn = await loadHaConnection(admin, ctx.household.id); } catch (e) { return { error: errMsg(e) }; }
  if (!conn) return { error: "Home Assistant isn't connected." };
  try {
    const changed = await conn.client.callService(call.domain, call.service, call.data);
    // Services return the states they changed; fall back to reading the full list when HA returns nothing for this entity.
    const s = changed.find((c) => c.entity_id === ent.entity_id) ?? (await conn.client.states()).find((c) => c.entity_id === ent.entity_id);
    if (s) await admin.from("smart_entities").update({ last_state: s.state.slice(0, 255), last_attributes: pickAttributes(s.attributes), state_updated_at: new Date().toISOString() }).eq("id", ent.id);
    if (conn.status !== "connected") await markHa(admin, ctx.household.id, conn.integrationId, true, "Control request succeeded");
    await admin.from("audit_logs").insert({ household_id: ctx.household.id, actor_user_id: ctx.userId, actor_member_id: ctx.member?.id ?? null, actor_device_id: ctx.deviceId, action: "smarthome.control", entity_type: "smart_entity", entity_id: ent.id, details: { entity: ent.entity_id, op: o.data, ...(value != null ? { value } : {}) } });
    refresh();
    return { state: s ? describeState(ent.entity_id, s.state, s.attributes) : "Sent" };
  } catch (e) {
    await markHa(admin, ctx.household.id, conn.integrationId, false, errMsg(e), e instanceof HaError && e.authFailed);
    return { error: errMsg(e) };
  }
}

/** "Check now" on the integrations page: a real GET /api/ with the stored token. */
export async function checkHomeAssistant(): Promise<Result> {
  const ctx = await getContext();
  if (!ctx?.can("integrations", "manage")) return { error: "Only household admins can check the connection." };
  const admin = createAdminClient();
  try {
    const conn = await loadHaConnection(admin, ctx.household.id);
    if (!conn) return { error: "Home Assistant isn't connected." };
    try { await conn.client.check(); } catch (e) { await markHa(admin, ctx.household.id, conn.integrationId, false, errMsg(e), e instanceof HaError && e.authFailed); refresh(); return { error: errMsg(e) }; }
    await markHa(admin, ctx.household.id, conn.integrationId, true, "API running");
    refresh();
    return { message: "Home Assistant answered." };
  } catch (e) { return { error: errMsg(e) }; }
}
