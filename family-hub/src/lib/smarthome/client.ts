/** Minimal Home Assistant REST client (https://developers.home-assistant.io/docs/api/rest/). */
export interface HaState { entity_id: string; state: string; attributes: Record<string, unknown>; last_changed?: string }

export class HaError extends Error {
  constructor(message: string, readonly authFailed = false) { super(message); }
}

/** Home Assistant usually lives on the home network, so private addresses are allowed; only http(s) base URLs, no credentials or query. */
export function normalizeBaseUrl(raw: string): string {
  let u: URL;
  try { u = new URL(raw.trim()); } catch { throw new HaError("That isn't a valid address. Example: http://homeassistant.local:8123"); }
  if (u.protocol !== "http:" && u.protocol !== "https:") throw new HaError("Use an http:// or https:// address.");
  if (u.username || u.password || u.search || u.hash) throw new HaError("Leave out user names, ? and # parts.");
  return `${u.origin}${u.pathname.replace(/\/+$/, "")}`;
}

export class HomeAssistantClient {
  constructor(private readonly baseUrl: string, private readonly token: string, private readonly fetcher: typeof fetch = fetch) {}

  private async req(path: string, init: RequestInit = {}) {
    let res: Response;
    try {
      res = await this.fetcher(`${this.baseUrl}${path}`, {
        ...init, redirect: "error", signal: AbortSignal.timeout(10_000),
        headers: { authorization: `Bearer ${this.token}`, "content-type": "application/json", ...(init.headers ?? {}) },
      });
    } catch (e) {
      throw new HaError(`Couldn't reach Home Assistant (${(e as Error).name === "TimeoutError" ? "timed out" : (e as Error).message}).`);
    }
    if (res.status === 401 || res.status === 403) throw new HaError("Home Assistant refused the access token. Create a new long-lived token and reconnect.", true);
    if (res.status === 404) throw new HaError("Home Assistant doesn't know that device (or the address is wrong).");
    if (!res.ok) throw new HaError(`Home Assistant answered HTTP ${res.status}.`);
    return res;
  }

  /** GET /api/ answers {"message":"API running."} when the URL and token are right. */
  async check(): Promise<void> {
    const body = await (await this.req("/api/")).json().catch(() => null) as { message?: string } | null;
    if (body?.message !== "API running.") throw new HaError("That address answered, but it doesn't look like Home Assistant.");
  }
  async states(): Promise<HaState[]> {
    const body = await (await this.req("/api/states")).json();
    if (!Array.isArray(body)) throw new HaError("Unexpected answer from Home Assistant.");
    return body as HaState[];
  }
  async state(entityId: string): Promise<HaState> {
    return (await (await this.req(`/api/states/${encodeURIComponent(entityId)}`)).json()) as HaState;
  }
  /** Service call that returns data (e.g. weather.get_forecasts); HA answers { changed_states, service_response }. */
  async callServiceForResponse(domain: string, service: string, data: Record<string, unknown>): Promise<Record<string, unknown>> {
    const body = await (await this.req(`/api/services/${encodeURIComponent(domain)}/${encodeURIComponent(service)}?return_response`, { method: "POST", body: JSON.stringify(data) })).json().catch(() => null) as { service_response?: Record<string, unknown> } | null;
    return body?.service_response ?? {};
  }
  async callService(domain: string, service: string, data: Record<string, unknown>): Promise<HaState[]> {
    const body = await (await this.req(`/api/services/${encodeURIComponent(domain)}/${encodeURIComponent(service)}`, { method: "POST", body: JSON.stringify(data) })).json().catch(() => []);
    return Array.isArray(body) ? (body as HaState[]) : [];
  }
}
