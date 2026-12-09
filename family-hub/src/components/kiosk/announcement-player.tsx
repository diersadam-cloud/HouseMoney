"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Megaphone } from "lucide-react";
import { realtimeReady } from "@/lib/supabase/browser";
import { ackAnnouncement } from "@/modules/devices/actions";
import { announcementAllowed, localMinutes, type DevicePolicy } from "@/lib/devices/policy";
import { isNativeApp, nativeDevice } from "@/lib/devices/native";
import { speakAnnouncement } from "@/lib/devices/speaker";
import { cn } from "@/lib/utils";

export interface Delivery {
  id: string; status: string; announcement_id?: string;
  announcements: { text: string; priority: "low" | "normal" | "high" | "urgent"; voice: string | null; rate: number | null; chime: boolean | null; volume: number | null; expires_at: string } | null;
}
const PLAYED_KEY = "fh-announcements-played";

/** Plays spoken announcements for this device one at a time and reports playback status. */
export function useAnnouncementPlayer(deviceId: string | null, policy: DevicePolicy, tz: string) {
  const [current, setCurrent] = useState<{ text: string; urgent: boolean } | null>(null);
  const queue = useRef<Delivery[]>([]);
  const busy = useRef(false);
  const policyRef = useRef(policy);
  useEffect(() => { policyRef.current = policy; }, [policy]);

  const pump = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      while (queue.current.length) {
        const d = queue.current.shift()!;
        const seen = new Set<string>(JSON.parse(localStorage.getItem(PLAYED_KEY) ?? "[]"));
        if (seen.has(d.id) || !d.announcements) continue; // never play twice (Realtime + heartbeat + reloads)
        seen.add(d.id);
        localStorage.setItem(PLAYED_KEY, JSON.stringify([...seen].slice(-300)));
        const a = d.announcements, p = policyRef.current;
        await ackAnnouncement(d.id, "delivered");
        const offlinePlayed = d.announcement_id ? (JSON.parse(localStorage.getItem("fh-played-announcements") ?? "{}") as Record<string, string>)[d.announcement_id] : undefined;
        if (offlinePlayed) { await ackAnnouncement(d.id, "played", `Played while offline at ${new Date(offlinePlayed).toLocaleTimeString()}`); continue; }
        if (new Date(a.expires_at) < new Date()) { await ackAnnouncement(d.id, "expired", "Arrived too late to be useful"); continue; }
        if (!announcementAllowed(p, localMinutes(new Date(), tz), a.priority)) { await ackAnnouncement(d.id, "skipped_quiet", "Quiet hours on this device"); continue; }
        if (isNativeApp() && p.screen.wakeForAnnouncements) await nativeDevice.wake().catch(() => undefined);
        setCurrent({ text: a.text, urgent: a.priority === "urgent" });
        await ackAnnouncement(d.id, "playing");
        const r = await speakAnnouncement({ text: a.text, voice: a.voice ?? p.announcements.voice, rate: a.rate ?? p.announcements.rate, chime: a.chime ?? p.announcements.chime, urgent: a.priority === "urgent", volume: a.volume ?? p.volume.announcementLevel });
        await ackAnnouncement(d.id, r.played ? "played" : "failed", r.played ? (r.volumeRestored ? "Volume restored afterwards" : null) : r.error ?? "Couldn't play");
        await new Promise((res) => setTimeout(res, 2500));
        setCurrent(null);
      }
    } finally {
      busy.current = false;
    }
  }, [tz]);

  const enqueue = useCallback((ds: Delivery[], freshPolicy?: DevicePolicy) => {
    // The heartbeat's policy arrives with its deliveries; use it before React re-renders.
    if (freshPolicy) policyRef.current = freshPolicy;
    for (const d of ds) if (!queue.current.some((q) => q.id === d.id)) queue.current.push(d);
    const rank = { urgent: 0, high: 1, normal: 2, low: 3 } as const;
    queue.current.sort((x, y) => rank[x.announcements?.priority ?? "normal"] - rank[y.announcements?.priority ?? "normal"]);
    void pump();
  }, [pump]);

  useEffect(() => {
    if (!deviceId) return;
    let stop = false, remove = () => {};
    void realtimeReady().then((supabase) => {
      if (stop) return;
      const ch = supabase.channel(`announce:${deviceId}:${Math.random().toString(36).slice(2)}`)
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "announcement_deliveries", filter: `device_id=eq.${deviceId}` }, async (payload) => {
          const row = payload.new as { id: string; status: string; announcement_id: string };
          const { data } = await supabase.from("announcements").select("text,priority,voice,rate,chime,volume,expires_at").eq("id", row.announcement_id).maybeSingle();
          enqueue([{ id: row.id, status: row.status, announcement_id: row.announcement_id, announcements: data as Delivery["announcements"] }]);
        })
        .subscribe();
      remove = () => void supabase.removeChannel(ch);
    });
    return () => { stop = true; remove(); };
  }, [deviceId, enqueue]);

  return { current, enqueue };
}

export function AnnouncementBanner({ current }: { current: { text: string; urgent: boolean } | null }) {
  if (!current) return null;
  return (
    <div role="status" aria-live="assertive" data-testid="spoken-announcement" className={cn("fixed inset-x-0 top-6 z-[65] mx-auto flex w-[min(52rem,calc(100vw-2rem))] items-center gap-4 rounded-3xl border-2 bg-card p-6 shadow-2xl", current.urgent ? "border-danger" : "border-accent")}>
      <Megaphone className={cn("h-8 w-8 shrink-0", current.urgent ? "text-danger" : "text-accent")} />
      <p className="font-display text-3xl">{current.text}</p>
    </div>
  );
}
