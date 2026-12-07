import "server-only";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import type { Household } from "@/lib/session";

type DB = SupabaseClient<Database>;
export const WEATHER_PROVIDER = "open-meteo";
const STALE_AFTER_MS = 3 * 3600_000; // older than this is shown as stale, never as current

const forecastSchema = z.object({
  timezone: z.string(),
  current: z.object({
    time: z.string(),
    temperature_2m: z.number(),
    apparent_temperature: z.number(),
    relative_humidity_2m: z.number(),
    weather_code: z.number(),
    wind_speed_10m: z.number(),
    is_day: z.number(),
  }),
  current_units: z.object({ temperature_2m: z.string(), wind_speed_10m: z.string() }),
  daily: z.object({
    time: z.array(z.string()),
    weather_code: z.array(z.number()),
    temperature_2m_max: z.array(z.number()),
    temperature_2m_min: z.array(z.number()),
    precipitation_probability_max: z.array(z.number().nullable()),
    sunrise: z.array(z.string()),
    sunset: z.array(z.string()),
  }),
});
export type Forecast = z.infer<typeof forecastSchema>;

export type WeatherView =
  | { status: "no_location" }
  | { status: "unavailable"; reason: string }
  | { status: "ok" | "stale"; fetchedAt: string; forecast: Forecast; place: string | null };

export function forecastUrl(lat: number, lon: number, units: "imperial" | "metric") {
  const u = new URL("https://api.open-meteo.com/v1/forecast");
  u.searchParams.set("latitude", lat.toFixed(4));
  u.searchParams.set("longitude", lon.toFixed(4));
  u.searchParams.set("current", "temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,is_day");
  u.searchParams.set("daily", "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset");
  u.searchParams.set("timezone", "auto");
  u.searchParams.set("forecast_days", "7");
  if (units === "imperial") {
    u.searchParams.set("temperature_unit", "fahrenheit");
    u.searchParams.set("wind_speed_unit", "mph");
    u.searchParams.set("precipitation_unit", "inch");
  }
  return u;
}

/** Fetches and validates a forecast. Throws on network/HTTP/shape errors (caller records health). */
export async function fetchForecast(lat: number, lon: number, units: "imperial" | "metric", fetcher: typeof fetch = fetch): Promise<Forecast> {
  const res = await fetcher(forecastUrl(lat, lon, units), { signal: AbortSignal.timeout(10_000), cache: "no-store" });
  if (!res.ok) throw new Error(`Weather provider returned HTTP ${res.status}`);
  return forecastSchema.parse(await res.json());
}

/** Service-role refresh for one household (worker + first-load). Records an integration health row. */
export async function refreshWeather(admin: DB, h: Pick<Household, "id" | "latitude" | "longitude" | "units">, fetcher?: typeof fetch) {
  if (h.latitude === null || h.longitude === null) return { ok: false as const, reason: "no_location" };
  const started = Date.now();
  try {
    const forecast = await fetchForecast(h.latitude, h.longitude, h.units as "imperial" | "metric", fetcher);
    await admin.from("weather_cache").upsert({ household_id: h.id, provider: WEATHER_PROVIDER, latitude: h.latitude, longitude: h.longitude, payload: forecast as never, fetched_at: new Date().toISOString() });
    await admin.from("integration_health").insert({ household_id: h.id, check_key: "weather", status: "connected", detail: "Forecast retrieved", latency_ms: Date.now() - started });
    return { ok: true as const };
  } catch (e) {
    const msg = (e as Error).message.slice(0, 300);
    await admin.from("integration_health").insert({ household_id: h.id, check_key: "weather", status: "error", detail: msg, corrective_action: "Check the server's internet access to api.open-meteo.com", latency_ms: Date.now() - started });
    return { ok: false as const, reason: msg };
  }
}

// Per-process backoff so an offline network doesn't delay every page render.
const lastInlineFailure = new Map<string, number>();

export async function readWeather(supabase: DB, h: Household): Promise<WeatherView> {
  if (h.latitude === null || h.longitude === null) return { status: "no_location" };
  let { data } = await supabase.from("weather_cache").select("payload,fetched_at,latitude,longitude").eq("household_id", h.id).maybeSingle();
  const moved = data && (Math.abs(data.latitude - h.latitude) > 0.01 || Math.abs(data.longitude - h.longitude) > 0.01);
  const recentlyFailed = Date.now() - (lastInlineFailure.get(h.id) ?? 0) < 10 * 60_000;
  if ((!data || moved || Date.now() - new Date(data.fetched_at).getTime() > 30 * 60_000) && !recentlyFailed) {
    // Refresh inline (bounded by the fetch timeout); the worker also refreshes every 30 minutes.
    const { createAdminClient } = await import("@/lib/supabase/admin");
    const r = await refreshWeather(createAdminClient(), h);
    if (!r.ok) lastInlineFailure.set(h.id, Date.now());
    if (r.ok) ({ data } = await supabase.from("weather_cache").select("payload,fetched_at,latitude,longitude").eq("household_id", h.id).maybeSingle());
    else if (!data || moved) return { status: "unavailable", reason: r.reason };
  } else if (recentlyFailed && (!data || moved)) {
    return { status: "unavailable", reason: "The weather service was unreachable a few minutes ago" };
  }
  if (!data) return { status: "unavailable", reason: "No forecast yet" };
  const parsed = forecastSchema.safeParse(data.payload);
  if (!parsed.success) return { status: "unavailable", reason: "Cached forecast is invalid" };
  const stale = Date.now() - new Date(data.fetched_at).getTime() > STALE_AFTER_MS;
  return { status: stale ? "stale" : "ok", fetchedAt: data.fetched_at, forecast: parsed.data, place: h.city };
}
