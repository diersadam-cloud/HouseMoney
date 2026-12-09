import "server-only";
import { choreText, dueTimeRules, eventText, localNow, maintenanceText, mealText, type Rule } from "@/lib/announcements/rules";
import { choreDueOn, type ChoreFrequency } from "@/lib/chores/schedule";
import { deliverPush, vapidConfig, webPushSender } from "@/lib/push/deliver";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { loadOccurrences } from "@/lib/calendar/queries";
import { refreshWeather } from "@/lib/weather/service";
import { parseHouseholdSettings } from "@/lib/settings";
import { planReminders } from "./reminders";
import { PermanentSyncError, pushEvent, syncIntegration } from "@/lib/integrations/sync";
import { loadHaConnection, markHa } from "@/lib/smarthome/connection";
import { HaError } from "@/lib/smarthome/client";

type DB = SupabaseClient<Database>;
export interface JobContext { admin: DB; fetcher: typeof fetch; now: () => Date }
export type Handler = (payload: Record<string, unknown>, ctx: JobContext, job: { household_id: string | null; id: number }) => Promise<string | void>;

/** Thrown for failures that retrying cannot fix; the job goes straight to "dead". */
export class PermanentJobError extends Error {}

const REMINDER_LOOKBACK_MS = 15 * 60_000;

export const handlers: Record<string, Handler> = {
  /** Fan out a sync job per active calendar integration. */
  "calendar.sync_all": async (_p, { admin }) => {
    const { data } = await admin.from("integrations").select("id,household_id").in("provider", ["google_calendar", "ics"]).in("status", ["connected", "degraded", "error", "config_required"]);
    const slot = Math.floor(Date.now() / 600_000); // one sync per integration per 10-minute slot
    for (const i of data ?? []) {
      await admin.from("jobs").upsert({ household_id: i.household_id, kind: "calendar.sync", payload: { integration_id: i.id }, idempotency_key: `calendar.sync:${i.id}:${slot}` }, { onConflict: "idempotency_key", ignoreDuplicates: true });
    }
    return `${data?.length ?? 0} integration(s) scheduled`;
  },

  "calendar.sync": async (p, { admin, fetcher }) => {
    try {
      const r = await syncIntegration(admin, String(p.integration_id), fetcher);
      return `${r.stats.length} calendar(s) synced`;
    } catch (e) {
      if (e instanceof PermanentSyncError) throw new PermanentJobError(e.message);
      throw e;
    }
  },

  "calendar.push_event": async (p, { admin, fetcher }) => {
    try {
      return await pushEvent(admin, String(p.event_id), fetcher);
    } catch (e) {
      if (e instanceof PermanentSyncError) throw new PermanentJobError(e.message);
      throw e;
    }
  },

  /** Creates due reminder notifications (deduplicated) for every household with reminders. */
  "calendar.reminders": async (_p, { admin, now }) => {
    const t = now();
    const { data: rows } = await admin.from("event_reminders").select("household_id,minutes_before");
    const maxByHousehold = new Map<string, number>();
    for (const r of rows ?? []) maxByHousehold.set(r.household_id, Math.max(maxByHousehold.get(r.household_id) ?? 0, r.minutes_before));
    let created = 0;
    for (const [householdId, maxMinutes] of maxByHousehold) {
      const { data: h } = await admin.from("households").select("timezone,settings").eq("id", householdId).single();
      if (!h) continue;
      const from = new Date(t.getTime() - REMINDER_LOOKBACK_MS - 60 * 60_000);
      const to = new Date(t.getTime() + (maxMinutes + 1) * 60_000);
      const [{ occurrences, calendars }, { data: members }] = await Promise.all([
        loadOccurrences(admin, householdId, from, to),
        admin.from("members").select("id,role,kind").eq("household_id", householdId).eq("is_active", true),
      ]);
      const settings = parseHouseholdSettings(h.settings);
      const due = planReminders(occurrences, calendars, members ?? [], t, REMINDER_LOOKBACK_MS, h.timezone, settings.appearance.clock24h);
      if (!due.length) continue;
      const { data: inserted, error } = await admin.from("notifications").upsert(
        due.map((d) => ({ household_id: householdId, member_id: d.memberId, category: "reminder", priority: "normal", title: d.title.slice(0, 200), body: d.body.slice(0, 2000), link: d.link, sensitive: d.sensitive, dedupe_key: d.dedupeKey, expires_at: new Date(t.getTime() + 2 * 86400_000).toISOString() })),
        { onConflict: "dedupe_key", ignoreDuplicates: true },
      ).select("id");
      if (error) throw error;
      created += inserted?.length ?? 0;
    }
    return `${created} reminder(s) created`;
  },

  "weather.refresh_all": async (_p, { admin, fetcher }) => {
    const { data: hs } = await admin.from("households").select("id,latitude,longitude,units").not("latitude", "is", null);
    let ok = 0, failed = 0;
    for (const h of hs ?? []) {
      if ((await refreshWeather(admin, h, fetcher)).ok) ok++;
      else failed++;
    }
    if (failed && !ok) throw new Error(`Weather refresh failed for all ${failed} household(s)`);
    return `${ok} refreshed, ${failed} failed`;
  },

  /** Marks integrations stale when they haven't succeeded recently; records weather freshness. */
  "health.check_all": async (_p, { admin, now }) => {
    const t = now().getTime();
    const { data: integs } = await admin.from("integrations").select("id,household_id,provider,status,last_success_at").in("status", ["connected", "degraded"]);
    let degraded = 0;
    for (const i of integs ?? []) {
      if (i.provider === "home_assistant") continue; // checked live below
      const age = i.last_success_at ? t - new Date(i.last_success_at).getTime() : Infinity;
      if (age > 2 * 3600_000 && i.status === "connected") {
        await admin.from("integrations").update({ status: "degraded" }).eq("id", i.id);
        await admin.from("integration_health").insert({ household_id: i.household_id, check_key: `integration:${i.id}`, status: "degraded", detail: "No successful sync in over 2 hours", corrective_action: "Check Background jobs for errors" });
        degraded++;
      }
    }
    const { data: weather } = await admin.from("weather_cache").select("household_id,fetched_at");
    for (const w of weather ?? []) {
      if (t - new Date(w.fetched_at).getTime() > 3 * 3600_000) {
        await admin.from("integration_health").insert({ household_id: w.household_id, check_key: "weather", status: "degraded", detail: "Forecast older than 3 hours", corrective_action: "Check the server's internet access to api.open-meteo.com" });
      }
    }
    // Home Assistant has no sync to age out, so ask it directly (GET /api/) and record the real result.
    const { data: has } = await admin.from("integrations").select("household_id").eq("provider", "home_assistant");
    let haFailed = 0;
    for (const hh of new Set((has ?? []).map((h) => h.household_id))) {
      try {
        const conn = await loadHaConnection(admin, hh);
        if (!conn) continue;
        try { await conn.client.check(); await markHa(admin, hh, conn.integrationId, true, "API running"); }
        catch (e) { haFailed++; await markHa(admin, hh, conn.integrationId, false, (e as Error).message, e instanceof HaError && e.authFailed); }
      } catch { haFailed++; }
    }
    return `${degraded} integration(s) marked degraded; ${haFailed} Home Assistant check(s) failed`;
  },

  /** Closes calls left ringing/active by a closed tab or lost connection. */
  "announcement.dispatch": async (p, { admin }) => {
    const id = String(p.announcement_id ?? "");
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw new PermanentJobError("bad announcement id");
    const { data, error } = await admin.rpc("dispatch_announcement", { p_id: id });
    if (error) throw new Error(error.message);
    return `${data ?? 0} device(s)`;
  },

  /** Automatic spoken announcements (bedtime, meals, chores, house jobs, event reminders). */
  "announcements.rules": async (_p, { admin, now }) => {
    const t = now();
    const { data: rules } = await admin.from("announcement_rules").select("*").eq("active", true);
    const byHousehold = new Map<string, NonNullable<typeof rules>>();
    for (const r of rules ?? []) byHousehold.set(r.household_id, [...(byHousehold.get(r.household_id) ?? []), r]);
    let sent = 0;
    for (const [hh, list] of byHousehold) {
      const { data: house } = await admin.from("households").select("timezone").eq("id", hh).single();
      if (!house) continue;
      const ln = localNow(t, house.timezone);
      const speak = async (r: (typeof list)[number], text: string, key: string, source: string) => {
        const { data: a } = await admin.from("announcements").insert({
          household_id: hh, text: text.slice(0, 500), priority: r.priority, target_all: r.target_all, target_device_ids: r.target_device_ids, target_rooms: r.target_rooms,
          scheduled_for: t.toISOString(), expires_at: new Date(t.getTime() + 30 * 60_000).toISOString(), source: source as never, source_key: key,
        }).select("id").maybeSingle(); // a duplicate key inserts nothing
        if (a) { await admin.rpc("dispatch_announcement", { p_id: a.id }); sent++; }
      };
      for (const r of dueTimeRules(list.map((x) => ({ ...x, time: x.time?.slice(0, 5) ?? null })) as Rule[], ln)) {
        let text: string | null = null;
        if (r.kind === "bedtime" || r.kind === "custom") text = r.text;
        else if (r.kind === "meal") {
          const { data } = await admin.from("meal_plan_entries").select("slot,title, recipes(title)").eq("household_id", hh).eq("date", ln.date);
          text = mealText((data ?? []).map((m) => ({ slot: m.slot, title: m.recipes?.title ?? m.title ?? "" })), ln.minutes);
        } else if (r.kind === "chore") {
          const [{ data: chores }, { data: done }, { data: people }] = await Promise.all([
            admin.from("chores").select("id,title,assignee_member_id,frequency,weekdays,start_date").eq("household_id", hh).eq("active", true).not("assignee_member_id", "is", null),
            admin.from("chore_completions").select("chore_id").eq("household_id", hh).eq("occurrence_date", ln.date).neq("status", "rejected"),
            admin.from("members").select("id,display_name").eq("household_id", hh).eq("is_active", true),
          ]);
          const finished = new Set((done ?? []).map((d) => d.chore_id));
          const left = (chores ?? []).filter((c) => !finished.has(c.id) && choreDueOn({ frequency: c.frequency as ChoreFrequency, weekdays: c.weekdays, start_date: c.start_date }, ln.date));
          text = choreText((people ?? []).map((p) => ({ name: p.display_name, left: left.filter((c) => c.assignee_member_id === p.id).map((c) => c.title) })));
        } else if (r.kind === "maintenance") {
          const { data } = await admin.from("maintenance_tasks").select("title,next_due").eq("household_id", hh).eq("active", true).lte("next_due", ln.date);
          text = maintenanceText((data ?? []).map((m) => ({ title: m.title, overdue: m.next_due < ln.date })));
        }
        if (text) await speak(list.find((x) => x.id === r.id)!, text, `rule:${r.id}:${ln.date}`, r.kind);
        await admin.from("announcement_rules").update({ last_fired_on: ln.date }).eq("id", r.id);
      }
      // Event reminders: only shared calendars and non-private events are spoken aloud.
      const eventRules = list.filter((r) => r.kind === "event" && r.minutes_before && r.weekdays.includes(ln.weekday));
      if (eventRules.length) {
        const maxBefore = Math.max(...eventRules.map((r) => r.minutes_before!));
        const { occurrences, calendars } = await loadOccurrences(admin, hh, t, new Date(t.getTime() + (maxBefore + 2) * 60_000));
        const shared = new Set(calendars.filter((c) => c.visibility === "household").map((c) => c.id));
        for (const r of eventRules) {
          const lo = t.getTime() + (r.minutes_before! - 1) * 60_000, hi = t.getTime() + (r.minutes_before! + 1) * 60_000;
          for (const o of occurrences) {
            const s = new Date(o.start).getTime();
            if (o.allDay || o.visibility === "private" || !shared.has(o.calendarId) || s < lo || s >= hi) continue;
            await speak(r, eventText(o.title, r.minutes_before!), `event:${r.id}:${o.eventId}:${o.start}`, "event");
          }
        }
      }
    }
    return `${sent} announcement(s)`;
  },

  "devices.audio_watch": async (_p, { admin }) => {
    const { data, error } = await admin.rpc("run_audio_watch");
    if (error) throw new Error(error.message);
    return `${data ?? 0} alert(s)`;
  },

  "maintenance.reminders": async (_p, { admin }) => {
    const { data, error } = await admin.rpc("run_maintenance_reminders");
    if (error) throw new Error(error.message);
    return `${data ?? 0} reminders`;
  },

  "documents.reminders": async (_p, { admin }) => {
    const { data, error } = await admin.rpc("run_document_reminders");
    if (error) throw new Error(error.message);
    return `${data ?? 0} reminders`;
  },

  "push.deliver": async (payload, { admin }) => {
    const id = String(payload.notification_id ?? "");
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw new PermanentJobError("bad notification id");
    const cfg = vapidConfig();
    return deliverPush(admin, id, cfg ? webPushSender(cfg) : null);
  },

  "intercom.expire_calls": async (_p, { admin, now }) => {
    const t = now().getTime();
    const { data: missed } = await admin.from("intercom_calls").update({ status: "missed", ended_at: new Date(t).toISOString() }).eq("status", "ringing").lt("created_at", new Date(t - 60_000).toISOString()).select("id");
    const { data: stale } = await admin.from("intercom_calls").update({ status: "ended", ended_at: new Date(t).toISOString() }).eq("status", "active").lt("answered_at", new Date(t - 2 * 3600_000).toISOString()).select("id");
    return `${missed?.length ?? 0} missed, ${stale?.length ?? 0} stale closed`;
  },

  /**
   * Retention for operational data only. Household content (events, lists, members…) is
   * never deleted here. Intercom announcements and call records are transient by design
   * and kept 30 days (documented in USER_GUIDE and BACKUP_RECOVERY).
   */
  "maintenance.cleanup": async (_p, { admin, now }) => {
    const t = now().getTime();
    const iso = (days: number) => new Date(t - days * 86400_000).toISOString();
    await admin.from("jobs").delete().eq("status", "succeeded").lt("finished_at", iso(14));
    await admin.from("oauth_states").delete().lt("expires_at", new Date(t).toISOString());
    await admin.from("device_pairings").delete().is("claimed_at", null).lt("expires_at", iso(1));
    await admin.from("integration_health").delete().lt("checked_at", iso(30));
    await admin.from("calendar_sync_runs").delete().lt("started_at", iso(30));
    await admin.from("notifications").delete().not("expires_at", "is", null).lt("expires_at", iso(7));
    await admin.from("profile_sessions").delete().lt("expires_at", iso(1));
    await admin.from("intercom_messages").delete().lt("expires_at", iso(30));
    await admin.from("intercom_calls").delete().lt("created_at", iso(30));
    return "ok";
  },
};
