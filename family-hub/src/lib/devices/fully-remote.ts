/**
 * Server → tablet calls to Fully Kiosk's Remote Admin REST API (PLUS license, "Remote Admin from
 * Local Network" enabled). Endpoints and auth are from https://www.fully-kiosk.com/docs/en/api/rest :
 * http://<tablet>:2323/<command>?type=json, authenticated with an API token (Fully 62+, header
 * "Authorization: Bearer <token>") or the Remote Admin password (?password=...).
 * The tablet is on the home network, so private addresses are expected here; only admins set them.
 */
export type FullyCommand = "getDeviceInfo" | "screenOn" | "screenOff" | "restartApp" | "loadStartUrl" | "toForeground" | "rebootDevice";
export const FULLY_COMMANDS: FullyCommand[] = ["getDeviceInfo", "screenOn", "screenOff", "restartApp", "loadStartUrl", "toForeground", "rebootDevice"];
export interface FullyAuth { kind: "token" | "password"; secret: string }

export class FullyRemoteError extends Error {
  constructor(message: string, readonly status: "unreachable" | "auth_failed" | "error") { super(message); }
}

/** http(s)://host[:port] only (no path, credentials or query). Defaults to Fully's port 2323. */
export function normalizeFullyUrl(raw: string): string {
  let u: URL;
  const withScheme = /^[a-z]+:\/\//i.test(raw.trim()) ? raw.trim() : `http://${raw.trim()}`;
  try { u = new URL(withScheme); } catch { throw new FullyRemoteError("That isn't a valid address. Example: http://192.168.1.31:2323", "error"); }
  if (u.protocol !== "http:" && u.protocol !== "https:") throw new FullyRemoteError("Use http:// or https://", "error");
  if (u.username || u.password || u.search || u.hash || (u.pathname && u.pathname !== "/")) throw new FullyRemoteError("Enter only the address and port, e.g. http://192.168.1.31:2323", "error");
  return `${u.protocol}//${u.hostname}${u.port ? `:${u.port}` : u.protocol === "http:" ? ":2323" : ""}`;
}

export function buildFullyRequest(base: string, cmd: FullyCommand, auth: FullyAuth): { url: string; headers: Record<string, string> } {
  const u = new URL(`${base}/${cmd}`);
  u.searchParams.set("type", "json");
  if (auth.kind === "password") u.searchParams.set("password", auth.secret);
  return { url: u.toString(), headers: auth.kind === "token" ? { authorization: `Bearer ${auth.secret}` } : {} };
}

/** Keeps a bounded set of simple values from getDeviceInfo (the full answer can be large). */
export function pickDeviceInfo(body: unknown): Record<string, string | number | boolean> {
  if (!body || typeof body !== "object" || Array.isArray(body)) return {};
  const out: Record<string, string | number | boolean> = {};
  for (const [k, v] of Object.entries(body as Record<string, unknown>)) {
    if (Object.keys(out).length >= 60) break;
    if (/password|token|secret|key$/i.test(k)) continue;
    if (typeof v === "number" || typeof v === "boolean") out[k] = v;
    else if (typeof v === "string" && v.length <= 200) out[k] = v;
  }
  return out;
}

export async function callFully(base: string, cmd: FullyCommand, auth: FullyAuth, fetcher: typeof fetch = fetch): Promise<Record<string, unknown>> {
  const { url, headers } = buildFullyRequest(base, cmd, auth);
  let res: Response;
  try {
    res = await fetcher(url, { headers: { accept: "application/json", ...headers }, redirect: "error", signal: AbortSignal.timeout(8_000), cache: "no-store" });
  } catch (e) {
    throw new FullyRemoteError(`The tablet didn't answer (${(e as Error).name === "TimeoutError" ? "timed out" : "unreachable"}). Is it on, on the Wi-Fi, with Remote Admin enabled?`, "unreachable");
  }
  if (res.status === 401 || res.status === 403) throw new FullyRemoteError("Fully refused the token or password.", "auth_failed");
  if (!res.ok) throw new FullyRemoteError(`Fully answered HTTP ${res.status}.`, "error");
  const body = await res.json().catch(() => null) as Record<string, unknown> | null;
  if (!body) throw new FullyRemoteError("Fully's answer wasn't JSON. Check the address (port 2323).", "error");
  if (String(body.status ?? "").toLowerCase() === "error") {
    const text = String(body.statusText ?? "Fully reported an error.");
    throw new FullyRemoteError(text.slice(0, 300), /password|login|auth|token/i.test(text) ? "auth_failed" : "error");
  }
  return body;
}
