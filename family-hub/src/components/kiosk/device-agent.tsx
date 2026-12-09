"use client";
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { realtimeReady } from "@/lib/supabase/browser";
import { ackCommand } from "@/modules/devices/actions";
import { DEFAULT_POLICY, clamp, localMinutes, targetBrightness, targetVolume, type DevicePolicy } from "@/lib/devices/policy";
import { isNativeApp, nativeDevice, readState } from "@/lib/devices/native";
import { speakAnnouncement } from "@/lib/devices/speaker";
import { AnnouncementBanner, useAnnouncementPlayer, type Delivery } from "./announcement-player";
import { OfflineMode } from "./offline-mode";
import { useRouter } from "next/navigation";

const APP_VERSION = process.env.NEXT_PUBLIC_APP_VERSION ?? "dev";
const POLICY_KEY = "fh-device-policy";
const DONE_KEY = "fh-device-commands-done";

interface Command { id: string; kind: string; payload: Record<string, unknown> }
interface AgentState { policy: DevicePolicy; deviceId: string | null; lastSyncAt: string | null; online: boolean }
const AgentContext = createContext<AgentState>({ policy: DEFAULT_POLICY, deviceId: null, lastSyncAt: null, online: true });
export const useDeviceAgent = () => useContext(AgentContext);

const readCached = (): DevicePolicy => {
  try { return { ...DEFAULT_POLICY, ...(JSON.parse(localStorage.getItem(POLICY_KEY) ?? "null") ?? {}) }; } catch { return DEFAULT_POLICY; }
};

/**
 * Runs on every paired display: reports state, receives the effective policy (cached for
 * offline use), applies it every minute, and executes remote commands exactly once.
 */
export function DeviceAgent({ tz, refreshRequestedAt, children }: { tz: string; refreshRequestedAt: string | null; children: React.ReactNode }) {
  const [state, setState] = useState<AgentState>({ policy: DEFAULT_POLICY, deviceId: null, lastSyncAt: null, online: true });
  const router = useRouter();
  const refreshSeen = useRef(refreshRequestedAt);
  const lastSync = useRef<string | null>(null);
  const beatRef = useRef<() => Promise<void>>(async () => {});
  const player = useAnnouncementPlayer(state.deviceId, state.policy, tz);
  const enqueueRef = useRef(player.enqueue);
  useEffect(() => { enqueueRef.current = player.enqueue; }, [player.enqueue]);

  // Commands run once even if they arrive by Realtime and heartbeat, or after a reload.
  const run = useRef(async (c: Command, policy: DevicePolicy) => {
    const done = new Set<string>(JSON.parse(localStorage.getItem(DONE_KEY) ?? "[]"));
    if (done.has(c.id)) return;
    done.add(c.id);
    localStorage.setItem(DONE_KEY, JSON.stringify([...done].slice(-200)));
    await ackCommand(c.id, "delivered");
    const native = isNativeApp();
    const p = c.payload ?? {};
    try {
      switch (c.kind) {
        case "set_volume": {
          if (!native) return void (await ackCommand(c.id, "unsupported", { reason: "A browser can't change the tablet's volume" }));
          const level = clamp(Number(p.level), 0, 100);
          const r = await nativeDevice.setVolume({ level });
          return void (await ackCommand(c.id, "done", { volume: r.volume, muted: r.muted }));
        }
        case "mute": case "unmute": {
          if (!native) return void (await ackCommand(c.id, "unsupported", { reason: "A browser can't mute the tablet" }));
          const r = await nativeDevice.setMuted({ muted: c.kind === "mute" });
          return void (await ackCommand(c.id, "done", { volume: r.volume, muted: r.muted }));
        }
        case "set_brightness": {
          if (!native) return void (await ackCommand(c.id, "unsupported", { reason: "A browser can't change screen brightness" }));
          const r = await nativeDevice.setBrightness({ level: clamp(Number(p.level), 0, 100) });
          return void (await ackCommand(c.id, "done", r as unknown as Record<string, unknown>));
        }
        case "wake": {
          if (!native) return void (await ackCommand(c.id, "unsupported", { reason: "A browser can't turn the screen on" }));
          await nativeDevice.wake();
          return void (await ackCommand(c.id, "done"));
        }
        case "test_sound": case "speak": {
          const text = c.kind === "test_sound" ? "This is a test from Family Hub. If you can hear this, announcements work on this display." : String(p.text ?? "").slice(0, 500);
          const r = await speakAnnouncement({ text, voice: policy.announcements.voice, rate: policy.announcements.rate, chime: policy.announcements.chime, volume: (p.volume as number | undefined) ?? policy.volume.announcementLevel });
          return void (await ackCommand(c.id, r.played ? "done" : "failed", { ...r }));
        }
        case "apply_policy":
          await ackCommand(c.id, "done");
          return void (await beatRef.current());
        case "reload":
          await ackCommand(c.id, "done");
          return void window.location.reload();
        case "exit_kiosk": {
          if (!native) return void (await ackCommand(c.id, "unsupported", { reason: "Only the Android app has kiosk mode" }));
          await nativeDevice.exitKiosk();
          return void (await ackCommand(c.id, "done"));
        }
        default:
          return void (await ackCommand(c.id, "unsupported", { reason: `Unknown command ${c.kind}` }));
      }
    } catch (e) {
      await ackCommand(c.id, "failed", { error: (e as Error).message });
    }
  });

  useEffect(() => {
    let alive = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- restore the cached policy so an offline display behaves as configured
    setState((s) => ({ ...s, policy: readCached() }));
    const beat = async () => {
      if (!navigator.onLine) { setState((s) => ({ ...s, online: false })); return; }
      try {
        const st = await readState(APP_VERSION);
        const r = await fetch("/api/device/heartbeat", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ version: APP_VERSION, state: { ...st, lastSyncAt: lastSync.current } }) });
        if (r.status === 401) { window.location.replace("/pair?revoked=1"); return; }
        const j = (await r.json()) as { paired: boolean; refreshRequestedAt: string | null; policy: DevicePolicy; commands: Command[]; announcements: Delivery[]; deviceId: string; serverTime: string };
        if (!j.paired) { window.location.replace("/pair?revoked=1"); return; }
        if (j.refreshRequestedAt && j.refreshRequestedAt !== refreshSeen.current) { window.location.reload(); return; }
        localStorage.setItem(POLICY_KEY, JSON.stringify(j.policy));
        lastSync.current = j.serverTime;
        if (!alive) return;
        setState({ policy: j.policy, deviceId: j.deviceId, lastSyncAt: j.serverTime, online: true });
        for (const c of j.commands) await run.current(c, j.policy);
        enqueueRef.current(j.announcements ?? [], j.policy);
      } catch {
        if (alive) setState((s) => ({ ...s, online: false }));
      }
    };
    beatRef.current = beat;
    void beat();
    const t = setInterval(beat, 60_000);
    const onOnline = () => void beat();
    window.addEventListener("online", onOnline);
    return () => { alive = false; clearInterval(t); window.removeEventListener("online", onOnline); };
  }, []);

  // Instant delivery of commands.
  useEffect(() => {
    if (!state.deviceId) return;
    let stop = false, remove = () => {};
    void realtimeReady().then((supabase) => {
      if (stop) return;
      const ch = supabase.channel(`device-commands:${state.deviceId}:${Math.random().toString(36).slice(2)}`)
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "device_commands", filter: `device_id=eq.${state.deviceId}` },
          (p) => void run.current(p.new as Command, readCached()))
        .on("postgres_changes", { event: "*", schema: "public", table: "device_policies" }, () => void beatRef.current())
        .subscribe();
      remove = () => void supabase.removeChannel(ch);
    });
    return () => { stop = true; remove(); };
  }, [state.deviceId]);

  // Apply the policy now and every minute (volume schedules, night mode, limits after a restart).
  useEffect(() => {
    if (!isNativeApp()) return;
    const apply = () => {
      const m = localMinutes(new Date(), tz);
      void nativeDevice.applyPolicy({ policy: state.policy, targetVolume: targetVolume(state.policy, m).level, targetBrightness: targetBrightness(state.policy, m).level }).catch(() => undefined);
    };
    apply();
    const t = setInterval(apply, 60_000);
    return () => clearInterval(t);
  }, [state.policy, tz]);

  return <AgentContext.Provider value={state}>{children}<AnnouncementBanner current={player.current} /><OfflineMode onBackOnline={() => router.refresh()} /></AgentContext.Provider>;
}
