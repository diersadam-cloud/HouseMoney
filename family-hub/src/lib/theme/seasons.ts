/** Seasonal decorations and theme presets. Pure, unit-tested. */
export type Season = "winter" | "spring" | "summer" | "autumn";
export type SeasonalSetting = "off" | "auto" | Season;

/** Meteorological seasons; flipped south of the equator (household latitude < 0). */
export function seasonFor(ymd: string, latitude: number | null): Season {
  const m = Number(ymd.slice(5, 7));
  const north: Season = m === 12 || m <= 2 ? "winter" : m <= 5 ? "spring" : m <= 8 ? "summer" : "autumn";
  if (latitude == null || latitude >= 0) return north;
  return ({ winter: "summer", spring: "autumn", summer: "winter", autumn: "spring" } as const)[north];
}

export function activeSeason(setting: SeasonalSetting, ymd: string, latitude: number | null): Season | null {
  if (setting === "off") return null;
  return setting === "auto" ? seasonFor(ymd, latitude) : setting;
}

export const SEASON_DECOR: Record<Season, { label: string; glyphs: string[] }> = {
  winter: { label: "Winter", glyphs: ["❄️", "⛄", "❄️", "🌲"] },
  spring: { label: "Spring", glyphs: ["🌷", "🌱", "🐣", "🌸"] },
  summer: { label: "Summer", glyphs: ["☀️", "🍉", "🌻", "🏖️"] },
  autumn: { label: "Autumn", glyphs: ["🍂", "🍁", "🎃", "🍎"] },
};

/** One-tap looks: accent, background and mode together. */
export const THEME_PRESETS = [
  { name: "Garden", accent: "#5f7254", background: "#f7f3ea", mode: "light" },
  { name: "Lake", accent: "#3a5f86", background: "#eef1f0", mode: "light" },
  { name: "Terracotta", accent: "#a65a3d", background: "#f7eee9", mode: "light" },
  { name: "Plum", accent: "#7d4f80", background: "#f3efe7", mode: "light" },
  { name: "Evening", accent: "#5f7254", background: "#f7f3ea", mode: "schedule" },
  { name: "Night owl", accent: "#2f6b5e", background: "#eeece7", mode: "dark" },
] as const;
