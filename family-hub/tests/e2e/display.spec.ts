import { test, expect, makeHousehold, login } from "./fixtures";

test("pair a wall display, switch to a profile with a PIN, then revoke it", async ({ page, browser, consoleErrors }) => {
  const h = await makeHousehold();
  // Owner sets a PIN; a child profile needs none.
  await h.client.rpc("set_member_pin", { p_member_id: h.ownerMemberId, p_pin: "4826" });
  await h.client.from("members").insert({ household_id: h.householdId, display_name: "Riley", role: "child", kind: "person", color: "#3a5f86" });

  await login(page, h.email, h.password);
  await page.goto("/settings/devices");
  await page.getByRole("button", { name: "Pair a display" }).click();
  await page.getByLabel("Display name").fill("Kitchen");
  await page.getByRole("button", { name: "Create code" }).click();
  const code = (await page.getByTestId("pairing-code").textContent())!.replace("-", "");
  expect(code).toMatch(/^[A-Z0-9]{8}$/);

  // The display is a separate browser with no human session.
  const kiosk = await browser.newContext();
  const screen = await kiosk.newPage();
  await screen.goto("/pair");
  await screen.getByLabel("Pairing code").fill(code);
  await screen.getByRole("button", { name: "Pair display" }).click();
  await screen.waitForURL(/\/display$/);
  await expect(screen.getByText("E2E Household")).toBeVisible();
  // A code works only once.
  const other = await (await browser.newContext()).newPage();
  await other.goto("/pair");
  await other.getByLabel("Pairing code").fill(code);
  await other.getByRole("button", { name: "Pair display" }).click();
  await expect(other.getByText(/invalid or expired/)).toBeVisible();

  // Without a profile the display cannot open settings.
  await screen.goto("/settings");
  await screen.waitForURL(/\/display$/);

  // Child profile: no PIN.
  await screen.getByRole("button", { name: "Who's here?" }).click();
  await screen.getByRole("dialog").getByRole("button", { name: /Riley/ }).click();
  await screen.waitForURL(/\/home$/);
  await expect(screen.getByRole("heading", { name: /Riley/ })).toBeVisible();
  await screen.goto("/settings/devices");
  await screen.waitForURL(/\/home\?denied=1$/);
  await screen.goto("/display");
  await screen.getByRole("button", { name: "Done" }).click();
  await expect(screen.getByRole("button", { name: "Who's here?" })).toBeVisible();

  // Adult profile: wrong PIN rejected, right PIN accepted.
  await screen.getByRole("button", { name: "Who's here?" }).click();
  const dlg = screen.getByRole("dialog");
  await dlg.getByRole("button", { name: /Jordan/ }).click();
  for (const k of "1111") await dlg.getByRole("button", { name: k, exact: true }).click();
  await dlg.getByRole("button", { name: "OK" }).click();
  await expect(dlg.getByText("Wrong PIN.")).toBeVisible();
  for (const k of "4826") await dlg.getByRole("button", { name: k, exact: true }).click();
  await dlg.getByRole("button", { name: "OK" }).click();
  await screen.waitForURL(/\/home$/);
  await screen.goto("/settings/devices");
  await expect(screen.getByText("Kitchen")).toBeVisible();

  // Owner revokes the display; it is signed out.
  await page.reload();
  await expect(page.getByText("Online")).toBeVisible();
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Revoke" }).click();
  await expect(page.getByText(/Revoked displays/)).toBeVisible();
  await screen.goto("/display");
  await screen.waitForURL(/\/pair\?revoked=1$/);
  await expect(screen.getByLabel("Pairing code")).toBeVisible();

  expect(consoleErrors).toEqual([]);
  await kiosk.close();
});
