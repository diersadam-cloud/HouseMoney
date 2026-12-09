import { test, expect, makeHousehold, login, admin } from "./fixtures";
import { startFakeHomeAssistant } from "../fixtures/fake-home-assistant";

// Uses a local Home Assistant TEST DOUBLE; a real installation has not been verified.
test("connect Home Assistant, pick devices, and control them", async ({ page, consoleErrors }) => {
  const ha = await startFakeHomeAssistant();
  try {
    const h = await makeHousehold();
    await login(page, h.email, h.password);
    await page.goto("/smart-home");
    const setup = page.getByTestId("smart-setup");
    await setup.getByLabel("Home Assistant address").fill(ha.url);
    await setup.getByLabel("Long-lived access token").fill("wrong-token-wrong-token-wrong");
    await setup.getByRole("button", { name: "Connect" }).click();
    await expect(setup.getByText(/refused the access token/)).toBeVisible();
    await setup.getByLabel("Long-lived access token").fill(ha.token);
    await setup.getByRole("button", { name: "Connect" }).click();
    await expect(setup.getByText(/Connected to Home Assistant/)).toBeVisible();
    expect(await page.content()).not.toContain(ha.token);

    await setup.getByRole("button", { name: "Add devices" }).click();
    for (const n of ["[TEST] Kitchen light", "[TEST] Front door", "[TEST] Thermostat", "[TEST] Outside"]) await setup.getByRole("checkbox", { name: new RegExp(`^${n.replace(/[[\]]/g, "\\$&")} `) }).check();
    await setup.getByRole("button", { name: /Add 4 selected/ }).click();
    await expect(setup.getByText("Added 4 devices.")).toBeVisible();

    const light = page.getByTestId("smart-[TEST] Kitchen light");
    await light.getByRole("button", { name: "Turn on [TEST] Kitchen light" }).click();
    await expect(light.getByTestId("smart-state")).toHaveText("On");
    expect(ha.states.get("light.test_kitchen")!.state).toBe("on");

    const thermo = page.getByTestId("smart-[TEST] Thermostat");
    await thermo.getByRole("button", { name: "Warmer [TEST] Thermostat" }).click();
    await expect(thermo.getByText("20.5°", { exact: true })).toBeVisible();

    const door = page.getByTestId("smart-[TEST] Front door");
    await expect(door.getByText("Adults")).toBeVisible();
    await door.getByRole("button", { name: "Unlock [TEST] Front door" }).click();
    await door.getByRole("button", { name: "Yes, unlock" }).click();
    await expect(door.getByTestId("smart-state")).toHaveText("Unlocked");
    await expect(page.getByTestId("smart-[TEST] Outside").getByTestId("smart-state")).toHaveText("4.2 °C");
    expect(ha.calls.map((c) => `${c.domain}.${c.service}`)).toEqual(["light.turn_on", "climate.set_temperature", "lock.unlock"]);

    // Rooms group the tiles.
    await setup.getByText("Edit devices").click();
    await setup.getByLabel("Room for light.test_kitchen").fill("Kitchen");
    await setup.getByTestId("edit-light.test_kitchen").getByRole("button", { name: "Save" }).click();
    await expect(page.getByRole("region", { name: "Kitchen" }).getByTestId("smart-[TEST] Kitchen light")).toBeVisible();

    const { data: audit } = await admin.from("audit_logs").select("action,details").eq("household_id", h.householdId).eq("action", "smarthome.control");
    expect(audit).toHaveLength(3);
    const { data: cached } = await admin.from("smart_entities").select("last_attributes").eq("entity_id", "sensor.test_outside").eq("household_id", h.householdId).single();
    expect(cached!.last_attributes).not.toHaveProperty("access_token");

    await page.goto("/settings/integrations");
    await page.getByRole("button", { name: "Check now" }).click();
    await expect(page.getByText("Home Assistant answered.")).toBeVisible();
    await page.goto("/smart-home");

    // When Home Assistant goes away, the last state is shown and controls are disabled.
    await ha.close();
    await page.reload();
    await expect(page.getByText(/Couldn't reach Home Assistant/)).toBeVisible();
    await expect(light.getByTestId("smart-state")).toHaveText("On");
    await expect(light.getByRole("button")).toHaveCount(0);
    expect(consoleErrors).toEqual([]);
  } finally {
    await ha.close().catch(() => {});
  }
});
