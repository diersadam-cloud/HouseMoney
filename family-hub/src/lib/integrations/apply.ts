import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { toEventRow, type ExternalEvent } from "./external-event";

type DB = SupabaseClient<Database>;

export interface ApplyStats { created: number; updated: number; deleted: number; skipped: number; unsupported: number }

/**
 * Writes pulled external events into one calendar (service role; never enqueues a push).
 * - full=true: anything previously synced but absent from `events` is tombstoned.
 * - Local edits not yet pushed (sync_state pending_push/push_failed) win unless the
 *   remote copy changed more recently (last-writer-wins on timestamps), and are counted
 *   as skipped so the push job can deliver them.
 */
export async function applyExternalEvents(admin: DB, cal: { id: string; household_id: string }, events: ExternalEvent[], opts: { full: boolean }): Promise<ApplyStats> {
  const stats: ApplyStats = { created: 0, updated: 0, deleted: 0, skipped: 0, unsupported: 0 };
  const masters = events.filter((e) => !e.recurrenceId);
  const overrides = events.filter((e) => e.recurrenceId);

  const { data: existingRows, error } = await admin.from("calendar_events")
    .select("id,external_id,external_etag,sync_state,updated_at,deleted_at,version")
    .eq("calendar_id", cal.id).not("external_id", "is", null);
  if (error) throw error;
  const existing = new Map<string, NonNullable<typeof existingRows>[number]>((existingRows ?? []).map((r) => [r.external_id!, r]));
  const now = new Date().toISOString();

  for (const e of masters) {
    const prev = existing.get(e.uid);
    if (e.cancelled) {
      if (prev && !prev.deleted_at) {
        await admin.from("calendar_events").update({ deleted_at: now, sync_state: "synced", version: prev.version + 1 }).eq("id", prev.id);
        stats.deleted++;
      }
      continue;
    }
    if (prev && !prev.deleted_at && e.etag && prev.external_etag === e.etag) continue; // unchanged
    if (prev && (prev.sync_state === "pending_push" || prev.sync_state === "push_failed")) {
      const remoteNewer = e.updated && new Date(e.updated) > new Date(prev.updated_at);
      if (!remoteNewer) { stats.skipped++; continue; }
    }
    const { row, unsupportedRule } = toEventRow(e);
    if (unsupportedRule) stats.unsupported++;
    const fields = { ...row, external_etag: e.etag ?? null, external_updated_at: e.updated ?? null, sync_state: "synced" as const, deleted_at: null };
    if (prev) {
      // Bump the version so an editor holding the old copy gets a clear conflict instead of overwriting.
      const { error: ue } = await admin.from("calendar_events").update({ ...fields, version: prev.version + 1 }).eq("id", prev.id);
      if (ue) { stats.skipped++; continue; }
      stats.updated++;
    } else {
      const { data: ins, error: ie } = await admin.from("calendar_events")
        .insert({ ...fields, household_id: cal.household_id, calendar_id: cal.id, external_id: e.uid }).select("id,external_id,external_etag,sync_state,updated_at,deleted_at,version").single();
      if (ie || !ins) { stats.skipped++; continue; }
      existing.set(e.uid, { ...ins, external_id: e.uid });
      stats.created++;
    }
    // EXDATEs → cancelled exceptions (replace the synced set for this series).
    const id = existing.get(e.uid)!.id;
    if (e.exdates?.length) {
      await admin.from("event_exceptions").upsert(
        e.exdates.map((x) => ({ event_id: id, household_id: cal.household_id, original_start: x, cancelled: true })),
        { onConflict: "event_id,original_start" },
      );
    }
  }

  for (const o of overrides) {
    const master = existing.get(o.uid);
    if (!master) { stats.skipped++; continue; }
    const base = { event_id: master.id, household_id: cal.household_id, original_start: o.recurrenceId!, external_id: `${o.uid}@${o.recurrenceId}` };
    if (o.cancelled) {
      await admin.from("event_exceptions").upsert({ ...base, cancelled: true, title: null, description: null, location: null, starts_at: null, ends_at: null }, { onConflict: "event_id,original_start" });
    } else {
      const { row } = toEventRow(o);
      await admin.from("event_exceptions").upsert({ ...base, cancelled: false, title: row.title, description: row.description, location: row.location, starts_at: row.starts_at, ends_at: row.ends_at }, { onConflict: "event_id,original_start" });
    }
    stats.updated++;
  }

  if (opts.full) {
    const seen = new Set(masters.filter((m) => !m.cancelled).map((m) => m.uid));
    const gone = (existingRows ?? []).filter((r) => !r.deleted_at && !seen.has(r.external_id!) && r.sync_state === "synced");
    for (let i = 0; i < gone.length; i += 200) {
      await admin.from("calendar_events").update({ deleted_at: now }).in("id", gone.slice(i, i + 200).map((r) => r.id));
    }
    stats.deleted += gone.length;
  }
  return stats;
}
