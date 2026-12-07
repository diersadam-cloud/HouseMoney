import "server-only";

export interface GeoResult {
  name: string;
  latitude: number;
  longitude: number;
  admin1?: string;
  country_code?: string;
  timezone?: string;
}

/** Open-Meteo geocoding (no key). Returns null when unreachable or not found — never a guess. */
export async function geocode(query: string, countryCode?: string): Promise<{ result: GeoResult | null; error?: string }> {
  const url = new URL("https://geocoding-api.open-meteo.com/v1/search");
  url.searchParams.set("name", query);
  url.searchParams.set("count", "1");
  url.searchParams.set("language", "en");
  if (countryCode) url.searchParams.set("countryCode", countryCode);
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(8000), cache: "no-store" });
    if (!res.ok) return { result: null, error: `Geocoding service returned ${res.status}` };
    const json = (await res.json()) as { results?: GeoResult[] };
    return { result: json.results?.[0] ?? null };
  } catch (e) {
    return { result: null, error: `Geocoding service unreachable (${(e as Error).name})` };
  }
}
