/**
 * TEST DOUBLES ONLY — not Fully Kiosk Browser.
 *  - startFakeFullyRemote(): imitates the Remote Admin REST API (GET /<command>?type=json, Bearer token).
 *  - FULLY_JS_STUB: an init script that defines window.fully with the documented JavaScript-interface
 *    methods, recording every call in window.__fullyCalls.
 * They prove Family Hub calls the documented API correctly; a real tablet must still be checked.
 */
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";

export interface FakeFullyRemote { url: string; token: string; calls: { path: string; auth: string | undefined }[]; close: () => Promise<void> }

export async function startFakeFullyRemote(token = `test-fully-token-${Math.random().toString(36).slice(2)}`): Promise<FakeFullyRemote> {
  const calls: FakeFullyRemote["calls"] = [];
  const server: Server = createServer((req, res) => {
    const u = new URL(req.url ?? "/", "http://x");
    calls.push({ path: u.pathname, auth: req.headers.authorization });
    const send = (status: number, body: unknown) => { res.writeHead(status, { "content-type": "application/json" }); res.end(JSON.stringify(body)); };
    if (req.headers.authorization !== `Bearer ${token}`) return send(401, { status: "Error", statusText: "Please login" });
    if (u.searchParams.get("type") !== "json") return send(400, { status: "Error", statusText: "type=json missing" });
    if (u.pathname === "/getDeviceInfo") return send(200, { batteryLevel: 64, isPlugged: true, screenOn: true, appVersionName: "1.60-test", deviceModel: "[TEST] onn. tablet", ip4: "192.168.50.31", kioskLocked: true, remoteAdminPassword: "never-stored" });
    if (["/screenOn", "/screenOff", "/restartApp", "/loadStartUrl", "/toForeground", "/rebootDevice"].includes(u.pathname)) return send(200, { status: "OK", statusText: "done" });
    send(404, { status: "Error", statusText: "Unknown command" });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const { port } = server.address() as AddressInfo;
  return { url: `http://127.0.0.1:${port}`, token, calls, close: () => new Promise((r) => server.close(() => r())) };
}

/** Page init script: a recording stand-in for Fully's `fully` object. */
export const FULLY_JS_STUB = `(() => {
  const calls = []; window.__fullyCalls = calls;
  const st = { volume: { 3: 30, 9: 30 }, brightness: 128, screenOn: true };
  const rec = (name, args) => calls.push([name, ...args]);
  window.fully = {
    getFullyVersion: () => "1.60-test", getAndroidVersion: () => "13", getDeviceModel: () => "[TEST] onn. tablet", getIp4Address: () => "192.168.50.31",
    getBatteryLevel: () => 77, isPlugged: () => true, getScreenOn: () => st.screenOn, getScreenBrightness: () => st.brightness,
    setScreenBrightness: (l) => { rec("setScreenBrightness", [l]); st.brightness = l; },
    getAudioVolume: (s) => st.volume[s] ?? 0, setAudioVolume: (l, s) => { rec("setAudioVolume", [l, s]); st.volume[s] = l; },
    turnScreenOn: () => { rec("turnScreenOn", []); st.screenOn = true; }, turnScreenOff: (k) => { rec("turnScreenOff", [k]); st.screenOn = false; },
    restartApp: () => rec("restartApp", []), reboot: () => rec("reboot", []), loadStartUrl: () => rec("loadStartUrl", []),
    isKioskLocked: () => true,
    textToSpeech: (t, l, e, q) => { rec("textToSpeech", [t]); setTimeout(() => window.__fhFullyTts && window.__fhFullyTts(true), 50); },
    bind: (ev, code) => rec("bind", [ev]),
  };
})();`;
