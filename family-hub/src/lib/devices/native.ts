"use client";
/**
 * Bridge to the Android app's native "FamilyHubDevice" plugin (android/…/FamilyHubDevicePlugin.kt).
 * In a normal browser there is no plugin: every call reports itself as unsupported and the
 * web display uses browser features where they exist (speech, wake lock, battery API).
 */
import { Capacitor, registerPlugin } from "@capacitor/core";
import type { Capability, DevicePolicy } from "./policy";
import { fullyState, getFully } from "./fully";
import { clockSkewMs } from "./clock";

export interface NativeState {
  platform: "android" | "ios" | "web" | "desktop";
  osName?: string; osVersion?: string; model?: string; appVersion?: string;
  battery?: number | null; charging?: boolean | null;
  volume?: number | null; muted?: boolean | null; brightness?: number | null;
  audioOutput?: string | null; audioDevices?: { name: string; type: string; connected: boolean }[];
  capabilities: Partial<Record<Capability, boolean>>;
  browser?: "fully" | "android-app" | "browser";
  ipAddress?: string | null; screenOn?: boolean | null; fullyVersion?: string; clockSkewMs?: number;
}
export interface NativeVoice { id: string; name: string; lang: string }

interface FamilyHubDevicePlugin {
  getState(): Promise<NativeState>;
  setVolume(o: { level: number }): Promise<{ volume: number; muted: boolean }>;
  setMuted(o: { muted: boolean }): Promise<{ volume: number; muted: boolean }>;
  setBrightness(o: { level: number }): Promise<{ brightness: number }>;
  applyPolicy(o: { policy: DevicePolicy; targetVolume: number; targetBrightness: number }): Promise<{ applied: string[]; unsupported: string[] }>;
  wake(): Promise<void>;
  speak(o: { text: string; voice?: string | null; rate?: number; volume?: number | null; chime?: boolean }): Promise<{ played: boolean; volumeBefore: number | null; volumeRestored: boolean }>;
  getVoices(): Promise<{ voices: NativeVoice[] }>;
  exitKiosk(): Promise<void>;
  releaseDeviceOwner(): Promise<{ deviceOwner: boolean }>;
  listen(o: { lang?: string }): Promise<{ text: string }>;
  storeGet(o: { key: string }): Promise<{ value: string | null }>;
  storeSet(o: { key: string; value: string }): Promise<void>;
}

export const isNativeApp = () => Capacitor.isNativePlatform();
export const nativeDevice = registerPlugin<FamilyHubDevicePlugin>("FamilyHubDevice");

/** What this screen can report and do right now. */
export async function readState(appVersion: string): Promise<NativeState & { appVersion: string; userAgent: string }> {
  const ua = navigator.userAgent;
  if (isNativeApp()) {
    try { return { ...(await nativeDevice.getState()), browser: "android-app", clockSkewMs: clockSkewMs(), appVersion, userAgent: ua }; } catch { /* fall through to web */ }
  }
  const fully = getFully();
  if (fully) return { ...fullyState(fully), browser: "fully", clockSkewMs: clockSkewMs(), appVersion, userAgent: ua };
  let battery: number | null = null, charging: boolean | null = null;
  try {
    const b = await (navigator as Navigator & { getBattery?: () => Promise<{ level: number; charging: boolean }> }).getBattery?.();
    if (b) { battery = Math.round(b.level * 100); charging = b.charging; }
  } catch { /* not available */ }
  const os = /Android ([\d.]+)/.exec(ua) ? ["Android", /Android ([\d.]+)/.exec(ua)![1]] : /iPhone OS ([\d_]+)|iPad.*OS ([\d_]+)/.exec(ua) ? ["iOS", (/OS ([\d_]+)/.exec(ua)?.[1] ?? "").replace(/_/g, ".")]
    : /Windows NT/.test(ua) ? ["Windows", ""] : /Mac OS X/.test(ua) ? ["macOS", ""] : /Linux/.test(ua) ? ["Linux", ""] : ["Unknown", ""];
  const platform = /iPhone|iPad/.test(ua) ? "ios" : /Android/.test(ua) ? "android" : "web";
  return {
    browser: "browser", clockSkewMs: clockSkewMs(),
    platform, osName: os[0], osVersion: os[1], appVersion, userAgent: ua, battery, charging, volume: null, muted: null, brightness: null, audioOutput: null, audioDevices: [],
    // A browser can't change the tablet's hardware volume or brightness; it can speak and keep the screen on.
    capabilities: { tts: "speechSynthesis" in window, voices: "speechSynthesis" in window, keepOn: "wakeLock" in navigator, battery: battery !== null },
  };
}
