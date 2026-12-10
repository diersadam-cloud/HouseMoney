import { describe, expect, it } from "vitest";
import { addLogin, admin, newHousehold, pairDevice } from "./helpers";

describe("smart home entities", () => {
  it("admins choose entities; adults-only ones are hidden from teens and bare displays; secrets stay unreachable", async () => {
    const h = await newHousehold("smart");
    const teen = await addLogin(h.owner.client, h.householdId, "teen");
    const adult = await addLogin(h.owner.client, h.householdId, "adult");
    const display = await pairDevice(h.owner.client, h.householdId);
    const { data: integ } = await admin.from("integrations").insert({ household_id: h.householdId, provider: "home_assistant", display_name: "[TEST] HA", status: "connected" }).select("id").single();
    await admin.from("integration_secrets").insert({ integration_id: integ!.id, ciphertext: "test-ciphertext" });

    const row = (entity_id: string, adults_only = false) => ({ household_id: h.householdId, integration_id: integ!.id, entity_id, name: entity_id, adults_only });
    expect((await h.owner.client.from("smart_entities").insert([row("light.test_kitchen"), row("lock.test_front", true)])).error).toBeNull();
    expect((await adult.client.from("smart_entities").insert(row("light.test_other"))).error).not.toBeNull();
    expect((await h.owner.client.from("smart_entities").insert({ ...row("light.test_x"), integration_id: crypto.randomUUID() })).error).not.toBeNull();
    expect((await h.owner.client.from("smart_entities").insert(row("not an entity"))).error).not.toBeNull();

    const seen = async (c: typeof teen.client) => ((await c.from("smart_entities").select("entity_id").eq("household_id", h.householdId).order("entity_id")).data ?? []).map((r) => r.entity_id);
    expect(await seen(h.owner.client)).toEqual(["light.test_kitchen", "lock.test_front"]);
    expect(await seen(adult.client)).toEqual(["light.test_kitchen", "lock.test_front"]);
    expect(await seen(teen.client)).toEqual(["light.test_kitchen"]);
    expect(await seen(display.client)).toEqual(["light.test_kitchen"]);

    expect((await teen.client.from("smart_entities").update({ adults_only: false }).eq("entity_id", "light.test_kitchen").select("id")).data).toEqual([]);
    expect((await h.owner.client.from("smart_entities").update({ last_state: "on" } as never).eq("entity_id", "light.test_kitchen")).error).not.toBeNull();
    expect((await h.owner.client.from("integration_secrets").select("ciphertext")).error).not.toBeNull();
  });
});

describe("smart home health check", () => {
  it("the hourly health job asks Home Assistant directly and records the real result", async () => {
    const { handlers } = await import("@/lib/jobs/handlers");
    const { storeHaSecret } = await import("@/lib/smarthome/connection");
    const { startFakeHomeAssistant } = await import("../fixtures/fake-home-assistant");
    const ha = await startFakeHomeAssistant();
    const h = await newHousehold("smart-health");
    const { data: integ } = await admin.from("integrations").insert({ household_id: h.householdId, provider: "home_assistant", display_name: "[TEST] HA", status: "connected", last_success_at: new Date(Date.now() - 5 * 3600_000).toISOString() }).select("id").single();
    await storeHaSecret(admin, integ!.id, ha.url, ha.token);
    const run = () => handlers["health.check_all"]!({}, { admin, fetcher: fetch, now: () => new Date() }, { household_id: null, id: 0 });
    await run();
    expect((await admin.from("integrations").select("status").eq("id", integ!.id).single()).data!.status).toBe("connected");
    await ha.close();
    await run();
    const after = (await admin.from("integrations").select("status,last_error").eq("id", integ!.id).single()).data!;
    expect(after.status).toBe("error");
    expect(after.last_error).toMatch(/Couldn't reach Home Assistant/);
  });
});

describe("weather from Home Assistant", () => {
  it("the weather job reads the household's HA weather entity into the cache; no other service is contacted", async () => {
    const { handlers } = await import("@/lib/jobs/handlers");
    const { storeHaSecret } = await import("@/lib/smarthome/connection");
    const { startFakeHomeAssistant } = await import("../fixtures/fake-home-assistant");
    const ha = await startFakeHomeAssistant();
    const h = await newHousehold("weather");
    const { data: integ } = await admin.from("integrations").insert({ household_id: h.householdId, provider: "home_assistant", display_name: "[TEST] HA", status: "connected" }).select("id").single();
    await storeHaSecret(admin, integ!.id, ha.url, ha.token);
    const seen: string[] = [];
    const fetcher = ((u: string | URL | Request, init?: RequestInit) => { seen.push(new URL(String(u instanceof Request ? u.url : u)).origin); return fetch(u, init); }) as typeof fetch;
    try {
      await handlers["weather.refresh_all"]!({}, { admin, fetcher, now: () => new Date() }, { household_id: null, id: 0 });
      const { data } = await h.owner.client.from("weather_cache").select("provider,payload").eq("household_id", h.householdId).single();
      const p = data!.payload as { entityId: string; current: { condition: string; temperature: number }; daily: { condition: string; high: number; low: number; precipitationProbability: number }[] };
      expect(data!.provider).toBe("home-assistant");
      expect(p.entityId).toBe("weather.test_home");
      expect(p.current).toMatchObject({ condition: "partlycloudy", temperature: 6.5 });
      expect(p.daily[0]).toMatchObject({ condition: "rainy", high: 9, low: 3, precipitationProbability: 70 });
      // Other test households' (stopped) Home Assistant doubles are also tried; every request stays on this machine.
      expect(seen).toContain(ha.url);
      expect(seen.every((o) => o.startsWith("http://127.0.0.1:"))).toBe(true);
    } finally {
      await ha.close();
    }
  });
});
