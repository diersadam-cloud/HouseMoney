import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { HaError, HomeAssistantClient, normalizeBaseUrl } from "@/lib/smarthome/client";
import { describeState, opsFor, pickAttributes, serviceCall } from "@/lib/smarthome/ops";
import { startFakeHomeAssistant, type FakeHa } from "../fixtures/fake-home-assistant";

describe("smart home operations", () => {
  it("maps operations to Home Assistant services and refuses the rest", () => {
    expect(serviceCall("light.kitchen", "on")).toEqual({ domain: "light", service: "turn_on", data: { entity_id: "light.kitchen" } });
    expect(serviceCall("scene.movie", "activate")).toMatchObject({ domain: "scene", service: "turn_on" });
    expect(serviceCall("lock.front", "unlock")).toMatchObject({ service: "unlock" });
    expect(serviceCall("cover.garage", "open")).toMatchObject({ service: "open_cover" });
    expect(serviceCall("sensor.temp", "on")).toEqual({ error: "That can't be done to this device." });
    expect(serviceCall("light.kitchen", "unlock")).toHaveProperty("error");
    expect(serviceCall("climate.hall", "set_temperature", 20.3)).toMatchObject({ data: { entity_id: "climate.hall", temperature: 20.5 } });
    expect(serviceCall("climate.hall", "set_temperature", 50)).toHaveProperty("error");
    expect(opsFor("alarm_control_panel.home")).toEqual([]);
  });
  it("describes states and keeps only safe attributes", () => {
    expect(describeState("sensor.out", "4.2", { unit_of_measurement: "°C" })).toBe("4.2 °C");
    expect(describeState("climate.hall", "heat", { current_temperature: 19.5, temperature: 20 })).toBe("Heat · now 19.5° · set to 20°");
    expect(describeState("lock.front", "locked")).toBe("Locked");
    expect(describeState("light.x", "unavailable")).toBe("Unavailable");
    expect(pickAttributes({ friendly_name: "A", access_token: "x", entity_picture: "/api/camera?token=1", temperature: 20, nested: { a: 1 } })).toEqual({ friendly_name: "A", temperature: 20 });
  });
  it("validates base URLs", () => {
    expect(normalizeBaseUrl("http://homeassistant.local:8123/")).toBe("http://homeassistant.local:8123");
    expect(normalizeBaseUrl("https://ha.example.org/ha/")).toBe("https://ha.example.org/ha");
    expect(() => normalizeBaseUrl("ftp://x")).toThrow(HaError);
    expect(() => normalizeBaseUrl("http://u:p@x")).toThrow(HaError);
  });
});

describe("Home Assistant client against the test double", () => {
  let ha: FakeHa;
  beforeAll(async () => { ha = await startFakeHomeAssistant(); });
  afterAll(() => ha.close());
  it("checks, lists and calls services", async () => {
    const c = new HomeAssistantClient(ha.url, ha.token);
    await c.check();
    expect((await c.states()).map((s) => s.entity_id)).toContain("light.test_kitchen");
    const changed = await c.callService("light", "turn_on", { entity_id: "light.test_kitchen" });
    expect(changed[0]).toMatchObject({ entity_id: "light.test_kitchen", state: "on" });
  });
  it("reports a bad token as an auth failure and an unreachable host clearly", async () => {
    await expect(new HomeAssistantClient(ha.url, "wrong").check()).rejects.toMatchObject({ authFailed: true });
    await expect(new HomeAssistantClient("http://127.0.0.1:9", "x").check()).rejects.toThrow(/Couldn't reach Home Assistant/);
  });
});
