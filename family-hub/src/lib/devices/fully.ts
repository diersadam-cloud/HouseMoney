"use client";
/**
 * Fully Kiosk Browser JavaScript Interface (PLUS license; enable "Advanced Web Settings → Enable JavaScript
 * Interface" and restrict Fully's URL whitelist to this server). Method names are from
 * https://www.fully-kiosk.com/docs/en/api/javascript . Value scales that the docs don't state
 * (brightness 0–255, volume 0–100) are clamped and should be checked on a real tablet.
 */
export interface FullyJs {
  getFullyVersion(): string;
  getAndroidVersion(): string;
  getDeviceModel(): string;
  getIp4Address(): string;
  getBatteryLevel(): number;
  isPlugged(): boolean;
  getScreenOn(): boolean;
  getScreenBrightness(): number;
  setScreenBrightness(level: number): void;
  getAudioVolume(stream: number): number;
  setAudioVolume(level: number, stream: number): void;
  turnScreenOn(): void;
  turnScreenOff(keepAlive: boolean): void;
  restartApp(): void;
  reboot(): void;
  loadStartUrl(): void;
  isKioskLocked(): boolean;
  textToSpeech(text: string, localeOrVoice: string, engine: string, queue: boolean): void;
  bind(event: string, code: string): void;
}

/** Android audio streams used by Fully: 3 = music/media, 9 = text-to-speech. */
export const STREAM_MUSIC = 3;
export const STREAM_TTS = 9;

export function getFully(): FullyJs | null {
  if (typeof window === "undefined") return null;
  const f = (window as unknown as { fully?: Partial<FullyJs> }).fully;
  return f && typeof f.getFullyVersion === "function" && typeof f.setAudioVolume === "function" ? (f as FullyJs) : null;
}

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, Math.round(n)));
const safe = <T,>(fn: () => T, fallback: T): T => { try { return fn(); } catch { return fallback; } };

/** Brightness as a percentage. Fully reports 0–255 (or 0–1 on some builds). */
export function brightnessPercent(raw: number): number | null {
  if (!Number.isFinite(raw) || raw < 0) return null;
  return clamp(raw <= 1 ? raw * 100 : (raw / 255) * 100, 0, 100);
}
export const brightnessRaw = (percent: number) => clamp((percent / 100) * 255, 1, 255); // never 0: a black screen looks broken

const MUTE_KEY = "fh-fully-volume-before-mute";

export function fullyState(f: FullyJs) {
  const vol = safe(() => f.getAudioVolume(STREAM_MUSIC), -1);
  return {
    platform: "android" as const,
    osName: "Android", osVersion: safe(() => f.getAndroidVersion(), ""), model: safe(() => f.getDeviceModel(), ""),
    battery: safe(() => clamp(f.getBatteryLevel(), 0, 100), null as number | null),
    charging: safe(() => f.isPlugged(), null as boolean | null),
    volume: vol >= 0 ? clamp(vol, 0, 100) : null,
    muted: vol === 0 && localStorage.getItem(MUTE_KEY) !== null,
    brightness: safe(() => brightnessPercent(f.getScreenBrightness()), null as number | null),
    screenOn: safe(() => f.getScreenOn(), null as boolean | null),
    ipAddress: safe(() => f.getIp4Address(), "") || null,
    fullyVersion: safe(() => f.getFullyVersion(), ""),
    audioOutput: null, audioDevices: [],
    capabilities: { volume: true, mute: true, brightness: true, wake: true, sleep: true, restartApp: true, tts: true, battery: true, kiosk: safe(() => f.isKioskLocked(), false) },
  };
}

export function fullySetVolume(f: FullyJs, level: number) {
  f.setAudioVolume(clamp(level, 0, 100), STREAM_MUSIC);
  f.setAudioVolume(clamp(level, 0, 100), STREAM_TTS);
  if (level > 0) localStorage.removeItem(MUTE_KEY);
  return { volume: safe(() => f.getAudioVolume(STREAM_MUSIC), level), muted: level === 0 };
}

/** Fully has no mute call: remember the level, set 0, and restore it on unmute. */
export function fullySetMuted(f: FullyJs, muted: boolean) {
  if (muted) {
    const now = safe(() => f.getAudioVolume(STREAM_MUSIC), 50);
    if (now > 0) localStorage.setItem(MUTE_KEY, String(now));
    f.setAudioVolume(0, STREAM_MUSIC); f.setAudioVolume(0, STREAM_TTS);
    return { volume: 0, muted: true };
  }
  const before = Number(localStorage.getItem(MUTE_KEY) ?? 50);
  localStorage.removeItem(MUTE_KEY);
  return fullySetVolume(f, before > 0 ? before : 50);
}

let ttsBound = false;
let ttsWaiter: ((ok: boolean) => void) | null = null;

/** Speaks with the tablet's own TTS engine; resolves when Fully reports the utterance finished (or after a timeout). */
export function fullySpeak(f: FullyJs, text: string, locale = ""): Promise<boolean> {
  if (!ttsBound) {
    (window as unknown as Record<string, unknown>).__fhFullyTts = (ok: boolean) => { ttsWaiter?.(ok); ttsWaiter = null; };
    f.bind("ttsUtteranceDone", "window.__fhFullyTts && window.__fhFullyTts(true);");
    f.bind("ttsUtteranceError", "window.__fhFullyTts && window.__fhFullyTts(false);");
    ttsBound = true;
  }
  return new Promise((resolve) => {
    const t = setTimeout(() => { ttsWaiter = null; resolve(true); }, 15_000 + text.length * 120);
    ttsWaiter = (ok) => { clearTimeout(t); resolve(ok); };
    f.textToSpeech(text, locale, "", false);
  });
}
