import "server-only";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import type { Household } from "@/lib/session";
import { loadHaConnection } from "@/lib/smarthome/connection";
import { parseHouseholdSettings } from "@/lib/settings";

/**
 * Weather comes from a Home Assistant `weather.*` entity on the local network (no internet service).
 * The worker refreshes it every 30 minutes into weather_cache; pages read the cache.
 */
type DB = SupabaseClient<Database>;
export const WEATHER_PROVIDER = "home-assistant";
const STALE_AFTER_MS = 3 * 3600_000; // older than this is shown as stale, never as current

const forecastSchema = z.object({
  entityId: z.string(),
  name: z.string(),
  current: z.object({
    condition: z.string(),
    temperature: z.number().nullable(),
    apparentTemperature: z.number().nullable(),
    humidity: z.number().nullable(),
    windSpeed: z.number().nullable(),
  }),
  units: z.object({ temperature: z.string(), windSpeed: z.string().nullable() }),
  daily: z.array(z.object({ date: z.string(), condition: z.string(), high: z.number().nullable(), low: z.number().nullable(), precipitationProbability: z.number().nullable() })),
});
export type Forecast = z.infer<typeof forecastSchema>;

export type WeatherView =
  | { status: "not_configured" }
  | { status: "unavailable"; reason: string }
  | { status: "ok" | "stale"; fetchedAt: string; forecast: Forecast; place: string | null };

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v)) ? Number(v) : null);

/** Turns HA's state + get_forecasts response into the cached shape. Pure, for tests. */
export function toForecast(entityId: string, state: { state: string; attributes: Record<string, unknown> }, forecastResponse: Record<string, unknown>, tz: string): Forecast {
  const a = state.attributes;
  const raw = (forecastResponse[entityId] as { forecast?: unknown[] } | undefined)?.forecast ?? [];
  const byDay = new Map<string, Forecast["daily"][number]>();
  for (const f of raw as Record<string, unknown>[]) {
    if (typeof f.datetime !== "string") continue;
    const date = new Intl.DateTimeFormat("sv-SE", { timeZone: tz }).format(new Date(f.datetime));
    if (byDay.has(date)) continue;
    byDay.set(date, { date, condition: typeof f.condition === "string" ? f.condition : "unknown", high: num(f.temperature), low: num(f.templow), precipitationProbability: num(f.precipitation_probability) });
  }
  return {
    entityId,
    name: typeof a.friendly_name === "string" ? a.friendly_name : entityId,
    current: { condition: state.state, temperature: num(a.temperature), apparentTemperature: num(a.apparent_temperature), humidity: num(a.humidity), windSpeed: num(a.wind_speed) },
    units: { temperature: typeof a.temperature_unit === "string" ? a.temperature_unit : "°", windSpeed: typeof a.wind_speed_unit === "string" ? a.wind_speed_unit : null },
    daily: [...byDay.values()].slice(0, 7),
  };
}

/** Service-role refresh for one household. Records a health row with the real outcome. */
export async function refreshWeather(admin: DB, h: Pick<Household, "id" | "timezone" | "settings">, fetcher?: typeof fetch) {
  const started = Date.now();
  let conn;
  try { conn = await loadHaConnection(admin, h.id, fetcher); } catch (e) { return { ok: false as const, reason: (e as Error).message }; }
  if (!conn) return { ok: false as const, reason: "not_configured" };
  try {
    let entityId = parseHouseholdSettings(h.settings).weatherEntity;
    if (!entityId) entityId = (await conn.client.states()).find((s) => s.entity_id.startsWith("weather."))?.entity_id ?? null;
    if (!entityId) return { ok: false as const, reason: "Home Assistant has no weather entity" };
    const state = await conn.client.state(entityId);
    // Forecasts are optional: older or local-only weather integrations may not provide them.
    const response = await conn.client.callServiceForResponse("weather", "get_forecasts", { entity_id: entityId, type: "daily" }).catch(() => ({}));
    const forecast = toForecast(entityId, state, response, h.timezone);
    await admin.from("weather_cache").upsert({ household_id: h.id, provider: WEATHER_PROVIDER, latitude: null, longitude: null, payload: forecast as never, fetched_at: new Date().toISOString() });
    await admin.from("integration_health").insert({ household_id: h.id, check_key: "weather", status: "connected", detail: `Read ${entityId} from Home Assistant`, latency_ms: Date.now() - started });
    return { ok: true as const };
  } catch (e) {
    const msg = (e as Error).message.slice(0, 300);
    await admin.from("integration_health").insert({ household_id: h.id, check_key: "weather", status: "error", detail: msg, corrective_action: "Check that Home Assistant is running and has a weather entity", latency_ms: Date.now() - started });
    return { ok: false as const, reason: msg };
  }
}

export async function readWeather(supabase: DB, h: Household): Promise<WeatherView> {
  const { data } = await supabase.from("weather_cache").select("payload,fetched_at").eq("household_id", h.id).maybeSingle();
  if (!data) {
    const { count } = await supabase.from("integrations").select("id", { count: "exact", head: true }).eq("household_id", h.id).eq("provider", "home_assistant");
    return count ? { status: "unavailable", reason: "Waiting for the first reading from Home Assistant" } : { status: "not_configured" };
  }
  const parsed = forecastSchema.safeParse(data.payload);
  if (!parsed.success) return { status: "unavailable", reason: "Waiting for the next reading from Home Assistant" };
  const stale = Date.now() - new Date(data.fetched_at).getTime() > STALE_AFTER_MS;
  return { status: stale ? "stale" : "ok", fetchedAt: data.fetched_at, forecast: parsed.data, place: h.city ?? parsed.data.name };
}
