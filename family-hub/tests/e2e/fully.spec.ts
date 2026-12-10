import { test, expect, makeHousehold, login, admin } from "./fixtures";
import { FULLY_JS_STUB, startFakeFullyRemote } from "../fixtures/fake-fully";

// Uses TEST DOUBLES for Fully Kiosk (JS interface stub + Remote Admin REST imitation). Real tablets must be checked separately.
test("a display in Fully Kiosk reports telemetry, obeys commands, and is controllable through Remote Admin", async ({ page, browser, consoleErrors }) => {
  const remote = await startFakeFullyRemote();
  try {
    const h = await makeHousehold();
    await login(page, h.email, h.password);
    await page.goto("/settings/devices");
    await page.getByRole("button", { name: "Pair a display" }).click();
    await page.getByLabel("Display name").fill("Hallway");
    await page.getByRole("button", { name: "Create code" }).click();
    const code = (await page.getByTestId("pairing-code").textContent())!.replace("-", "");
    await page.keyboard.press("Escape");

    // The tablet: Fully's JS interface present, and a clock that runs 10 minutes fast.
    const ctx = await browser.newContext();
    await ctx.addInitScript(FULLY_JS_STUB);
    const screen = await ctx.newPage();
    await screen.clock.install({ time: new Date(Date.now() + 10 * 60_000) });
    await screen.goto("/pair");
    await screen.getByLabel("Pairing code").fill(code);
    await screen.getByRole("button", { name: "Pair display" }).click();
    await screen.waitForURL(/\/display$/);

    const { data: dev } = await admin.from("devices").select("id").eq("household_id", h.householdId).single();
    await expect.poll(async () => (await admin.from("devices").select("browser,battery_level,ip_address,screen_on,brightness").eq("id", dev!.id).single()).data, { timeout: 20_000 })
      .toMatchObject({ browser: "fully", battery_level: 77, ip_address: "192.168.50.31", screen_on: true });
    // The display applies the household's brightness policy (70% by default) through Fully: 70% of 255.
    await expect.poll(() => screen.evaluate(() => JSON.stringify((window as unknown as { __fullyCalls: unknown[] }).__fullyCalls)), { timeout: 20_000 }).toContain('["setScreenBrightness",179]');
    // The tablet's 10-minute-fast clock is measured (second heartbeat reports it) and shown to admins.
    await screen.reload();
    await expect.poll(async () => (await admin.from("devices").select("clock_skew_ms").eq("id", dev!.id).single()).data?.clock_skew_ms ?? 0, { timeout: 20_000 }).toBeGreaterThan(9 * 60_000);

    await page.reload();
    await page.getByRole("button", { name: "Control" }).click();
    const dlg = page.getByRole("dialog");
    await expect(dlg.getByTestId("device-status")).toContainText("Fully Kiosk Browser");
    await expect(dlg.getByTestId("device-status")).toContainText("ahead of the server");
    await dlg.getByLabel("Set volume now").fill("40");
    await dlg.getByRole("button", { name: "Set volume" }).click();
    await dlg.getByRole("button", { name: "Screen off" }).first().click();
    await expect.poll(() => screen.evaluate(() => JSON.stringify((window as unknown as { __fullyCalls: unknown[] }).__fullyCalls)), { timeout: 20_000 })
      .toContain('["turnScreenOff",true]');
    const calls = await screen.evaluate(() => (window as unknown as { __fullyCalls: unknown[][] }).__fullyCalls);
    expect(calls).toContainEqual(["setAudioVolume", 40, 3]);
    await expect.poll(async () => (await admin.from("device_commands").select("kind,status").eq("device_id", dev!.id).in("kind", ["set_volume", "sleep"]).order("created_at")).data)
      .toEqual([{ kind: "set_volume", status: "done" }, { kind: "sleep", status: "done" }]);

    // Remote Admin: wrong token first, then the right one.
    const fr = dlg.getByTestId("fully-remote");
    await fr.getByLabel("Tablet address").fill(remote.url);
    await fr.getByLabel("API token").fill("wrong");
    await fr.getByRole("button", { name: "Connect" }).click();
    await expect(fr.getByText("Fully refused the token or password.")).toBeVisible();
    await fr.getByLabel("API token").fill(remote.token);
    await fr.getByRole("button", { name: "Connect" }).click();
    await expect(fr.getByText(/Connected to Fully Kiosk on Hallway/)).toBeVisible();
    await expect(fr.getByText("Reachable")).toBeVisible();
    await expect(fr).toContainText("[TEST] onn. tablet");
    await fr.getByRole("button", { name: "Screen off" }).click();
    await expect(fr.getByText("Screen turned off")).toBeVisible();
    expect(remote.calls.map((c) => c.path)).toContain("/screenOff");
    expect(remote.calls.filter((c) => c.path === "/screenOff").every((c) => c.auth === `Bearer ${remote.token}`)).toBe(true);
    const { data: stored } = await admin.from("device_remote_admin").select("ciphertext,last_info").eq("device_id", dev!.id).single();
    expect(stored!.ciphertext).not.toContain(remote.token);
    expect(stored!.last_info).not.toHaveProperty("remoteAdminPassword");
    // Admins can read the status but never the credential through the API.
    expect((await h.client.from("device_remote_admin").select("ciphertext").eq("device_id", dev!.id)).error).not.toBeNull();
    await ctx.close();
    expect(consoleErrors).toEqual([]);
  } finally {
    await remote.close();
  }
});
