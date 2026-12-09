import { test, expect, makeHousehold, login, admin, pairDisplay } from "./fixtures";

const nyMinutes = (offset: number) => {
  const p = new Intl.DateTimeFormat("en-GB", { timeZone: "America/New_York", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(Date.now() + offset * 60_000));
  return `${p.find((x) => x.type === "hour")!.value}:${p.find((x) => x.type === "minute")!.value}`;
};

test("device management: status, room, commands with real acknowledgements, household defaults", async ({ page, browser, consoleErrors }) => {
  const h = await makeHousehold();
  await login(page, h.email, h.password);
  const { screen, context } = await pairDisplay(page, browser);

  // The display's heartbeat reports what a browser can and can't do.
  await page.goto("/settings/devices");
  await expect(page.getByRole("heading", { name: "Device management" })).toBeVisible();
  await page.getByRole("button", { name: "Control" }).click();
  const dlg = page.getByRole("dialog");
  const status = dlg.getByTestId("device-status");
  await expect(status).toContainText("Browser");
  await expect(status).toContainText("Set media volume — not supported");
  await expect(dlg.getByRole("button", { name: "Set volume" })).toBeDisabled();

  await dlg.getByLabel("Room").fill("Kitchen");
  await dlg.getByRole("button", { name: "Save room" }).click();
  await expect(dlg.getByText("Room saved.")).toBeVisible();

  // A command the browser can do: the display reloads and confirms.
  await dlg.getByRole("button", { name: "Reload" }).click();
  await expect.poll(async () => (await admin.from("device_commands").select("status").eq("household_id", h.householdId).eq("kind", "reload").single()).data?.status, { timeout: 20_000 }).toBe("done");
  await page.reload();
  await page.getByRole("button", { name: "Control" }).click();
  await expect(page.getByRole("dialog").getByTestId("command-history")).toContainText("Reload");
  await expect(page.getByRole("dialog").getByTestId("command-history")).toContainText("done");
  await page.keyboard.press("Escape");

  // Household default: night display active now -> the browser display dims with a warm overlay.
  await page.getByRole("button", { name: "Settings for all devices" }).click();
  const all = page.getByRole("dialog");
  await all.getByLabel("Night display: dimmer, warmer screen").check();
  await all.getByLabel("From", { exact: true }).fill(nyMinutes(-5));
  await all.getByLabel("Until", { exact: true }).fill(nyMinutes(120));
  await all.getByRole("button", { name: "Save" }).click();
  await expect(all.getByText(/Saved for every device/)).toBeVisible();
  const { data: pol } = await admin.from("device_policies").select("policy").eq("household_id", h.householdId).single();
  expect((pol!.policy as { screen: { night: { enabled: boolean } } }).screen.night.enabled).toBe(true);
  await expect(screen.getByTestId("night-overlay")).toBeAttached({ timeout: 20_000 });

  expect(consoleErrors).toEqual([]);
  await context.close();
});
