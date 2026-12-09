import "server-only";
import type { AppContext } from "@/lib/session";
import { createUserClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { HaError } from "./client";
import { loadHaConnection, markHa } from "./connection";
import { describeState, opsFor, pickAttributes, type SmartOp } from "./ops";

export interface PanelEntity {
  id: string; entityId: string; name: string; room: string | null; adultsOnly: boolean; domain: string;
  state: string | null; label: string; attrs: Record<string, unknown>; ops: SmartOp[]; updatedAt: string | null;
}
export interface SmartPanel { connected: boolean; connectionName: string | null; live: boolean; error: string | null; entities: PanelEntity[] }

/** Entities the caller may see (RLS), with live state when Home Assistant answers; otherwise the last state seen, clearly marked. */
export async function loadSmartPanel(ctx: AppContext): Promise<SmartPanel> {
  const supabase = await createUserClient();
  const { data: rows } = await supabase.from("smart_entities").select("id,entity_id,domain,name,room,adults_only,position,last_state,last_attributes,state_updated_at").eq("household_id", ctx.household.id).order("position");
  const admin = createAdminClient();
  let conn = null, error: string | null = null, live = false;
  try { conn = await loadHaConnection(admin, ctx.household.id); } catch (e) { error = e instanceof HaError ? e.message : "The connection can't be read."; }
  const fresh = new Map<string, { state: string; attributes: Record<string, unknown> }>();
  if (conn && rows?.length) {
    try {
      for (const s of await conn.client.states()) fresh.set(s.entity_id, s);
      live = true;
      const now = new Date().toISOString();
      await Promise.all(rows.filter((r) => fresh.has(r.entity_id) && fresh.get(r.entity_id)!.state !== r.last_state).map((r) => {
        const s = fresh.get(r.entity_id)!;
        return admin.from("smart_entities").update({ last_state: s.state.slice(0, 255), last_attributes: pickAttributes(s.attributes), state_updated_at: now }).eq("id", r.id);
      }));
      if (conn.status !== "connected") await markHa(admin, ctx.household.id, conn.integrationId, true, "State refresh succeeded");
    } catch (e) {
      error = e instanceof HaError ? e.message : "Couldn't read device states.";
      if (conn.status === "connected") await markHa(admin, ctx.household.id, conn.integrationId, false, error, e instanceof HaError && e.authFailed);
    }
  }
  return {
    connected: !!conn, connectionName: conn?.displayName ?? null, live, error,
    entities: (rows ?? []).map((r) => {
      const f = fresh.get(r.entity_id);
      const state = f?.state ?? r.last_state;
      const attrs = f ? pickAttributes(f.attributes) : (r.last_attributes as Record<string, unknown>);
      return { id: r.id, entityId: r.entity_id, name: r.name, room: r.room, adultsOnly: r.adults_only, domain: r.domain ?? "", state, label: describeState(r.entity_id, state, attrs), attrs,
        ops: opsFor(r.entity_id), updatedAt: f ? new Date().toISOString() : r.state_updated_at };
    }),
  };
}
