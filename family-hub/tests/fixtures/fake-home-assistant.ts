/**
 * TEST DOUBLE ONLY: a tiny in-process imitation of the Home Assistant REST API (GET /api/,
 * GET /api/states, POST /api/services/<domain>/<service>) used by unit and e2e tests.
 * It is not Home Assistant and proves nothing about a live installation.
 */
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";

export interface FakeState { entity_id: string; state: string; attributes: Record<string, unknown> }
export interface FakeHa { url: string; token: string; states: Map<string, FakeState>; calls: { domain: string; service: string; data: Record<string, unknown> }[]; close: () => Promise<void> }

export const FAKE_HA_STATES: FakeState[] = [
  { entity_id: "light.test_kitchen", state: "off", attributes: { friendly_name: "[TEST] Kitchen light" } },
  { entity_id: "lock.test_front_door", state: "locked", attributes: { friendly_name: "[TEST] Front door" } },
  { entity_id: "climate.test_hall", state: "heat", attributes: { friendly_name: "[TEST] Thermostat", current_temperature: 19.5, temperature: 20, min_temp: 7, max_temp: 30 } },
  { entity_id: "scene.test_movie_night", state: "2026-01-01T00:00:00Z", attributes: { friendly_name: "[TEST] Movie night" } },
  { entity_id: "sensor.test_outside", state: "4.2", attributes: { friendly_name: "[TEST] Outside", unit_of_measurement: "°C", access_token: "should-not-be-cached" } },
];

export async function startFakeHomeAssistant(token = `test-ha-token-${Math.random().toString(36).slice(2)}`): Promise<FakeHa> {
  const states = new Map(FAKE_HA_STATES.map((s) => [s.entity_id, structuredClone(s)]));
  const calls: FakeHa["calls"] = [];
  const server: Server = createServer((req, res) => {
    const send = (status: number, body: unknown) => { res.writeHead(status, { "content-type": "application/json" }); res.end(JSON.stringify(body)); };
    if (req.headers.authorization !== `Bearer ${token}`) return send(401, { message: "Unauthorized" });
    if (req.method === "GET" && req.url === "/api/") return send(200, { message: "API running." });
    if (req.method === "GET" && req.url === "/api/states") return send(200, [...states.values()]);
    const m = req.url?.match(/^\/api\/services\/([a-z_]+)\/([a-z_]+)$/);
    if (req.method === "POST" && m) {
      let raw = "";
      req.on("data", (c) => (raw += c));
      req.on("end", () => {
        const data = JSON.parse(raw || "{}") as Record<string, unknown>;
        const [, domain, service] = m;
        calls.push({ domain: domain!, service: service!, data });
        const s = states.get(String(data.entity_id));
        if (!s) return send(400, { message: "Entity not found" });
        const next: Record<string, string> = { turn_on: "on", turn_off: "off", lock: "locked", unlock: "unlocked", open_cover: "open", close_cover: "closed" };
        if (service === "toggle") s.state = s.state === "on" ? "off" : "on";
        else if (service === "set_temperature") s.attributes.temperature = data.temperature;
        else if (domain === "scene") s.state = new Date().toISOString();
        else if (next[service!]) s.state = next[service!]!;
        send(200, [s]);
      });
      return;
    }
    send(404, { message: "Not found" });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const { port } = server.address() as AddressInfo;
  return { url: `http://127.0.0.1:${port}`, token, states, calls, close: () => new Promise((r) => server.close(() => r())) };
}
