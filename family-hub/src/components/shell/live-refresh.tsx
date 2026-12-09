"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { realtimeReady } from "@/lib/supabase/browser";

const TABLES = ["calendar_events", "event_exceptions", "event_members", "calendars", "members", "dashboard_widgets", "dashboard_layouts", "notifications", "households", "weather_cache", "devices", "lists", "list_items", "chores", "chore_completions", "rewards", "reward_redemptions", "recipes", "meal_plan_entries", "routines", "routine_step_checks", "routine_completions", "maintenance_tasks", "maintenance_logs", "point_adjustments", "allowance_ledger", "photos"] as const;

/**
 * Keeps a long-running screen current: Supabase Realtime change notifications (RLS-
 * filtered) trigger a debounced server refresh; a periodic refresh and a refresh on
 * reconnect/visibility cover missed messages. Data always comes from the server.
 */
export function LiveRefresh({ householdId, intervalMs = 5 * 60_000, onStatus }: { householdId: string; intervalMs?: number; onStatus?: (s: "live" | "connecting" | "offline") => void }) {
  const router = useRouter();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [, setStatus] = useState<"live" | "connecting" | "offline">("connecting");

  useEffect(() => {
    const report = (s: "live" | "connecting" | "offline") => { setStatus(s); onStatus?.(s); };
    // A refresh while offline makes Next fall back to a full page load, which would replace
    // a display's last good screen with a browser error page. Only refresh when online.
    const refresh = () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => { if (navigator.onLine) router.refresh(); }, 400);
    };
    let stop = false;
    let removeChannel = () => {};
    void realtimeReady().then((supabase) => {
      if (stop) return;
      let channel = supabase.channel(`household:${householdId}:${Math.random().toString(36).slice(2)}`);
      for (const t of TABLES) {
        channel = channel.on("postgres_changes", { event: "*", schema: "public", table: t, filter: t === "households" ? `id=eq.${householdId}` : `household_id=eq.${householdId}` }, refresh);
      }
      channel.subscribe((status) => {
        if (status === "SUBSCRIBED") report("live");
        else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") report("connecting");
      });
      removeChannel = () => void supabase.removeChannel(channel);
    });
    const periodic = setInterval(() => navigator.onLine && router.refresh(), intervalMs);
    const onOnline = () => { report("connecting"); router.refresh(); };
    const onOffline = () => report("offline");
    const onVisible = () => document.visibilityState === "visible" && navigator.onLine && router.refresh();
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    document.addEventListener("visibilitychange", onVisible);
    if (!navigator.onLine) report("offline");
    return () => {
      clearInterval(periodic);
      if (timer.current) clearTimeout(timer.current);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      document.removeEventListener("visibilitychange", onVisible);
      stop = true;
      removeChannel();
    };
  }, [householdId, intervalMs, router, onStatus]);
  return null;
}
