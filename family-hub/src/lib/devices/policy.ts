/**
 * Remote device policy: household defaults merged with per-device overrides.
 * Shared by the server (admin UI, heartbeat) and every client (web display and the
 * Android app), so they agree on what a device should be doing at any moment.
 */
import { z } from "zod";

const pct = z.number().int().min(0).max(100);
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);

export const devicePolicySchema = z.object({
  volume: z.object({
    level: pct.default(60),
    muted: z.boolean().default(false),
    min: pct.default(0),
    max: pct.default(100),
    lockButtons: z.boolean().default(false), // hold the configured level against the hardware buttons
    night: z.object({ enabled: z.boolean().default(false), level: pct.default(20), start: hhmm.default("21:00"), end: hhmm.default("07:00") }).prefault({}),
    schedule: z.array(z.object({ time: hhmm, level: pct })).max(8).default([]),
    announcementLevel: pct.nullable().default(null), // temporary level while speaking; null = keep current
  }).prefault({}),
  screen: z.object({
    brightness: pct.default(70),
    lockBrightness: z.boolean().default(false),
    alwaysOn: z.boolean().default(true),
    night: z.object({ enabled: z.boolean().default(false), brightness: pct.default(15), start: hhmm.default("21:00"), end: hhmm.default("06:30"), warm: z.boolean().default(true) }).prefault({}),
    wakeForAnnouncements: z.boolean().default(true),
  }).prefault({}),
  kiosk: z.object({
    enabled: z.boolean().default(false),
    autoLaunch: z.boolean().default(true),
    blockStatusBar: z.boolean().default(true),
    blockSettings: z.boolean().default(true),
    blockInstalls: z.boolean().default(true),
  }).prefault({}),
  audio: z.object({
    // Name (or part of it) of the speaker sound should play through, e.g. "JBL"; null = any.
    preferredOutput: z.string().trim().max(80).nullable().default(null),
  }).prefault({}),
  announcements: z.object({
    voice: z.string().max(120).nullable().default(null),
    rate: z.number().min(0.5).max(2).default(1),
    chime: z.boolean().default(true),
    quietStart: hhmm.nullable().default("21:30"),
    quietEnd: hhmm.nullable().default("07:00"),
  }).prefault({}),
});
export type DevicePolicy = z.infer<typeof devicePolicySchema>;
export const DEFAULT_POLICY: DevicePolicy = devicePolicySchema.parse({});

/** Partial overrides as stored (household or device level). Unknown keys are dropped. */
export const policyPatchSchema = z.record(z.string(), z.unknown());

export function deepMerge(a: unknown, b: unknown): unknown {
  if (b === undefined || b === null) return a;
  if (a && typeof a === "object" && !Array.isArray(a) && typeof b === "object" && !Array.isArray(b)) {
    const out: Record<string, unknown> = { ...(a as Record<string, unknown>) };
    for (const [k, v] of Object.entries(b as Record<string, unknown>)) out[k] = deepMerge(out[k], v);
    return out;
  }
  return b;
}

/** Effective policy for a device. Invalid stored values fall back section by section. */
export function resolvePolicy(household: unknown, device: unknown): DevicePolicy {
  const merged = deepMerge(deepMerge({}, household), device) as Record<string, unknown>;
  const out = { ...DEFAULT_POLICY } as Record<string, unknown>;
  for (const key of Object.keys(DEFAULT_POLICY) as (keyof DevicePolicy)[]) {
    const r = devicePolicySchema.shape[key].safeParse(merged?.[key] ?? {});
    if (r.success) out[key] = r.data;
  }
  const p = out as DevicePolicy;
  if (p.volume.min > p.volume.max) p.volume = { ...p.volume, min: p.volume.max };
  return p;
}

const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
export function inWindowAt(nowMin: number, start: string | null, end: string | null) {
  if (!start || !end) return false;
  const s = minutes(start), e = minutes(end);
  return s <= e ? nowMin >= s && nowMin < e : nowMin >= s || nowMin < e;
}
export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Local minutes since midnight in a time zone. */
export function localMinutes(now: Date, tz: string) {
  const p = new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(now);
  return Number(p.find((x) => x.type === "hour")!.value) * 60 + Number(p.find((x) => x.type === "minute")!.value);
}

/**
 * The volume a device should be at right now: the latest scheduled level at or before
 * now (wrapping from yesterday), else the base level; the night level inside the night
 * window; always clamped to [min, max].
 */
export function targetVolume(p: DevicePolicy, nowMin: number): { level: number; muted: boolean; reason: string } {
  const v = p.volume;
  let level = v.level, reason = "base level";
  if (v.schedule.length) {
    const sorted = [...v.schedule].sort((a, b) => minutes(a.time) - minutes(b.time));
    const hit = [...sorted].reverse().find((s) => minutes(s.time) <= nowMin) ?? sorted.at(-1)!;
    level = hit.level; reason = `scheduled at ${hit.time}`;
  }
  if (v.night.enabled && inWindowAt(nowMin, v.night.start, v.night.end)) { level = v.night.level; reason = "night level"; }
  return { level: clamp(level, v.min, v.max), muted: v.muted, reason };
}

export function targetBrightness(p: DevicePolicy, nowMin: number): { level: number; warm: boolean; night: boolean } {
  const s = p.screen;
  const night = s.night.enabled && inWindowAt(nowMin, s.night.start, s.night.end);
  return { level: night ? s.night.brightness : s.brightness, warm: night && s.night.warm, night };
}

/** Is an announcement allowed now? Urgent ones always play. */
export function announcementAllowed(p: DevicePolicy, nowMin: number, priority: "low" | "normal" | "high" | "urgent") {
  if (priority === "urgent") return true;
  return !inWindowAt(nowMin, p.announcements.quietStart, p.announcements.quietEnd);
}

/** What each platform can actually do; the admin UI shows anything missing as unsupported. */
export const CAPABILITIES = {
  volume: "Set media volume",
  mute: "Mute and unmute",
  volumeLock: "Hold volume against the hardware buttons",
  volumeButtonsBlocked: "Block the hardware volume buttons (Device Owner)",
  brightness: "Set screen brightness",
  brightnessLock: "Lock brightness (Device Owner)",
  wake: "Wake the screen",
  sleep: "Turn the screen off",
  restartApp: "Restart the kiosk browser",
  keepOn: "Keep the screen on",
  tts: "Speak announcements",
  voices: "Choose a voice",
  battery: "Report battery",
  audioOutputs: "Report audio outputs and Bluetooth speakers",
  kiosk: "Kiosk mode (pinned app)",
  deviceOwner: "Device Owner (full kiosk lockdown)",
  bootLaunch: "Start after the tablet restarts",
} as const;
export type Capability = keyof typeof CAPABILITIES;
