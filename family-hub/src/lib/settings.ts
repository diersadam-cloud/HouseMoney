import { z } from "zod";
import { localParts } from "./calendar/recurrence";

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);

export const ACCENTS = [
  { name: "Sage", value: "#5f7254" },
  { name: "Clay", value: "#a65a3d" },
  { name: "Lake", value: "#3a5f86" },
  { name: "Plum", value: "#7d4f80" },
  { name: "Pine", value: "#2f6b5e" },
  { name: "Walnut", value: "#6e533f" },
];
export const BACKGROUNDS = [
  { name: "Ivory", value: "#f7f3ea" },
  { name: "Linen", value: "#f3efe7" },
  { name: "Stone", value: "#eeece7" },
  { name: "Mist", value: "#eef1f0" },
  { name: "Blush", value: "#f7eee9" },
];

export const householdSettingsSchema = z.object({
  appearance: z
    .object({
      mode: z.enum(["light", "dark", "auto", "schedule"]).default("light"),
      accent: hex.default("#5f7254"),
      background: hex.default("#f7f3ea"),
      fontScale: z.number().min(0.85).max(1.5).default(1),
      nightStart: hhmm.default("20:30"),
      nightEnd: hhmm.default("06:30"),
      clock24h: z.boolean().default(false),
      weekStartsOn: z.union([z.literal(0), z.literal(1)]).default(0),
      seasonal: z.enum(["off", "auto", "winter", "spring", "summer", "autumn"]).default("off"),
    })
    .default({ mode: "light", accent: "#5f7254", background: "#f7f3ea", fontScale: 1, nightStart: "20:30", nightEnd: "06:30", clock24h: false, weekStartsOn: 0, seasonal: "off" }),
  calendar: z
    .object({ defaultReminderMinutes: z.number().int().min(0).max(10080).nullable().default(30), dayStartHour: z.number().int().min(0).max(12).default(7), dayEndHour: z.number().int().min(12).max(24).default(21) })
    .default({ defaultReminderMinutes: 30, dayStartHour: 7, dayEndHour: 21 }),
  quietHours: z.object({ start: hhmm.default("21:00"), end: hhmm.default("07:00") }).default({ start: "21:00", end: "07:00" }),
  currency: z.string().regex(/^[A-Z]{3}$/).default("USD"), // ISO 4217, for costs and allowance
  weatherEntity: z.string().regex(/^weather\.[a-z0-9_]+$/).nullable().default(null), // Home Assistant weather entity; null = first one found
});
export type HouseholdSettings = z.infer<typeof householdSettingsSchema>;

export function parseHouseholdSettings(raw: unknown): HouseholdSettings {
  const r = householdSettingsSchema.safeParse(raw ?? {});
  return r.success ? r.data : householdSettingsSchema.parse({});
}

export const deviceSettingsSchema = z.object({
  screensaverAfterMinutes: z.number().int().min(0).max(240).default(10), // 0 = off
  screensaverShowsEvents: z.boolean().default(false),
  screensaverPhotos: z.boolean().default(false), // photo frame instead of the clock
  photoSeconds: z.number().int().min(5).max(600).default(20),
  dimStart: hhmm.nullable().default("22:00"),
  dimEnd: hhmm.nullable().default("06:30"),
  dimLevel: z.number().min(0).max(0.9).default(0.6),
  sleepStart: hhmm.nullable().default(null),
  sleepEnd: hhmm.nullable().default(null),
  keepAwake: z.boolean().default(true),
  burnInShift: z.boolean().default(true),
  briefingTime: hhmm.nullable().default(null), // show the morning briefing at this local time
  briefingSpeak: z.boolean().default(true),
});
export type DeviceSettings = z.infer<typeof deviceSettingsSchema>;
export function parseDeviceSettings(raw: unknown): DeviceSettings {
  const r = deviceSettingsSchema.safeParse(raw ?? {});
  return r.success ? r.data : deviceSettingsSchema.parse({});
}

/** Is local time (in tz) inside a possibly overnight [start, end) window? */
export function inWindow(now: Date, tz: string, start: string | null, end: string | null): boolean {
  if (!start || !end) return false;
  const p = localParts(now, tz);
  const t = p.hh * 60 + p.mm;
  const [sh, sm] = start.split(":").map(Number);
  const [eh, em] = end.split(":").map(Number);
  const s = sh! * 60 + sm!;
  const e = eh! * 60 + em!;
  return s <= e ? t >= s && t < e : t >= s || t < e;
}

/** Resolved mode + CSS variables for <html>. */
export function appearance(settings: HouseholdSettings, now: Date, tz: string): { mode: "light" | "dark" | "auto"; style: Record<string, string> } {
  const a = settings.appearance;
  const mode = a.mode === "schedule" ? (inWindow(now, tz, a.nightStart, a.nightEnd) ? "dark" : "light") : a.mode;
  const style: Record<string, string> = { "--font-scale": String(a.fontScale) };
  if (mode !== "dark") {
    style["--accent"] = a.accent;
    style["--bg"] = a.background;
  }
  return { mode, style };
}
