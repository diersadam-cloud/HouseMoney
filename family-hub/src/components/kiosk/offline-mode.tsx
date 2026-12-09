"use client";
import { useEffect, useRef } from "react";
import { isNativeApp, nativeDevice } from "@/lib/devices/native";

const SNAP = "fh-snapshot", OUTBOX = "fh-outbox";
declare global {
  interface Window { FamilyHubOffline?: { mount: (el: HTMLElement, opts: Record<string, unknown>) => { unmount: () => void } } }
}

/** Loads the offline renderer while online so it's in memory if the network drops. */
function loadRenderer(): Promise<void> {
  if (window.FamilyHubOffline) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "/offline-display.js";
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error("offline renderer unavailable"));
    document.head.appendChild(s);
  });
}

async function readNative(key: string): Promise<string | null> {
  try { return (await nativeDevice.storeGet({ key })).value ?? null; } catch { return null; }
}
async function writeBoth(key: string, value: string) {
  localStorage.setItem(key, value);
  // The Android app's built-in fallback page reads the same data from native storage.
  if (isNativeApp()) await nativeDevice.storeSet({ key, value }).catch(() => undefined);
}

/** Saves a fresh snapshot for offline use (every 5 minutes while online). */
export async function refreshSnapshot(): Promise<boolean> {
  try {
    const r = await fetch("/api/display/snapshot", { cache: "no-store" });
    if (!r.ok) return false;
    await writeBoth(SNAP, await r.text());
    if (isNativeApp()) await nativeDevice.storeSet({ key: "serverUrl", value: window.location.origin }).catch(() => undefined);
    return true;
  } catch { return false; }
}

/** Replays offline actions once (server de-duplicates by action id) and keeps only what didn't go through. */
export async function flushOutbox(): Promise<number> {
  const web = JSON.parse(localStorage.getItem(OUTBOX) ?? "[]") as { id: string }[];
  const native = isNativeApp() ? (JSON.parse((await readNative(OUTBOX)) ?? "[]") as { id: string }[]) : [];
  const all = [...web, ...native.filter((n) => !web.some((w) => w.id === n.id))];
  if (!all.length) return 0;
  try {
    const r = await fetch("/api/display/sync", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ actions: all }) });
    if (!r.ok) return 0;
    const { results } = (await r.json()) as { results: { id: string; status: string }[] };
    // Every answered action is finished (done, duplicate, skipped with a reason, or invalid); only unanswered ones stay queued.
    const handled = new Set(results.map((x) => x.id));
    const left = all.filter((a) => !handled.has(a.id));
    await writeBoth(OUTBOX, JSON.stringify(left));
    return results.length;
  } catch { return 0; }
}

/**
 * Shows the offline screen after 45 seconds without a connection and hides it again
 * (syncing first) when the server answers.
 */
export function OfflineMode({ onBackOnline }: { onBackOnline: () => void }) {
  const mounted = useRef<{ unmount: () => void } | null>(null);
  // Latest callback without restarting the offline timer on every parent render.
  const backOnline = useRef(onBackOnline);
  useEffect(() => { backOnline.current = onBackOnline; }, [onBackOnline]);
  useEffect(() => {
    void loadRenderer().catch(() => undefined);
    void (async () => { await flushOutbox(); await refreshSnapshot(); })();
    let offlineSince: number | null = null;
    const reachable = async () => {
      if (!navigator.onLine) return false;
      try { return (await fetch("/api/health", { cache: "no-store" })).ok; } catch { return false; }
    };
    const check = async () => {
      if (await reachable()) {
        offlineSince = null;
        if (mounted.current) {
          await flushOutbox();
          mounted.current.unmount();
          mounted.current = null;
          backOnline.current();
        }
        return;
      }
      offlineSince ??= Date.now();
      if (!mounted.current && Date.now() - offlineSince >= 45_000 && window.FamilyHubOffline) {
        mounted.current = window.FamilyHubOffline.mount(document.body, {});
      }
    };
    const t = setInterval(check, 15_000);
    const snapTimer = setInterval(() => { if (!mounted.current) void refreshSnapshot(); }, 5 * 60_000);
    const onOff = () => { offlineSince ??= Date.now(); };
    window.addEventListener("offline", onOff);
    window.addEventListener("online", check);
    return () => { clearInterval(t); clearInterval(snapTimer); window.removeEventListener("offline", onOff); window.removeEventListener("online", check); mounted.current?.unmount(); };
  }, []);
  return null;
}
