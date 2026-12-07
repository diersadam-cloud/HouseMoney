import { test, expect, makeHousehold, login } from "./fixtures";

// Chromium's fake microphone lets two browser contexts hold a real WebRTC call over loopback.
test.use({ launchOptions: { args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", "--autoplay-policy=no-user-gesture-required"] } });

test("announce to a room, get a quick reply, then call it over WebRTC", async ({ page, browser, consoleErrors }) => {
  const h = await makeHousehold();
  await login(page, h.email, h.password);
  await page.context().grantPermissions(["microphone"]);

  // Pair the Kitchen display.
  await page.goto("/settings/devices");
  await page.getByRole("button", { name: "Pair a display" }).click();
  await page.getByLabel("Display name").fill("Kitchen");
  await page.getByRole("button", { name: "Create code" }).click();
  const code = (await page.getByTestId("pairing-code").textContent())!.replace("-", "");
  const kiosk = await browser.newContext({ permissions: ["microphone"] });
  const screen = await kiosk.newPage();
  await screen.goto("/pair");
  await screen.getByLabel("Pairing code").fill(code);
  await screen.getByRole("button", { name: "Pair display" }).click();
  await screen.waitForURL(/\/display$/);
  await expect(screen.getByRole("button", { name: "Intercom" })).toBeVisible();

  // The room appears online once the display's heartbeat lands.
  await page.goto("/intercom");
  const room = page.getByTestId("room-Kitchen");
  await expect(async () => { await page.reload(); await expect(room.getByText("Online")).toBeVisible({ timeout: 1000 }); }).toPass({ timeout: 20_000 });

  // Announcement -> appears on the display -> quick reply -> shows in history.
  await page.getByLabel("Message").fill("Dinner's ready!");
  await page.getByRole("button", { name: "Kitchen", exact: true }).click();
  await page.getByRole("button", { name: "Send announcement" }).click();
  await expect(page.getByText("Announcement sent.")).toBeVisible();
  const note = screen.getByTestId("intercom-announcement");
  await expect(note).toContainText("Dinner's ready!");
  await expect(note).toContainText("Jordan");
  await note.getByRole("button", { name: "On my way" }).click();
  await expect(note.getByText("Replied “On my way”")).toBeVisible();
  await page.reload();
  await expect(page.getByTestId("intercom-history")).toContainText("Kitchen: On my way");

  // Call: ring, answer on the display, both ends connect with live audio.
  await room.getByRole("button", { name: "Call" }).click();
  await expect(page.getByTestId("call-status")).toHaveText(/Ringing/);
  await expect(screen.getByTestId("call-status")).toHaveText("Incoming call");
  await screen.getByRole("button", { name: "Answer" }).click();
  await expect(page.getByTestId("call-status")).toHaveText("Connected", { timeout: 20_000 });
  await expect(screen.getByTestId("call-status")).toHaveText("Connected", { timeout: 20_000 });
  // Remote audio is a live track on both ends.
  for (const p of [page, screen]) {
    await expect.poll(() => p.getByTestId("intercom-remote-audio").evaluate((a: HTMLAudioElement) =>
      (a.srcObject as MediaStream | null)?.getAudioTracks().some((t) => t.readyState === "live") ?? false)).toBe(true);
  }
  await page.getByRole("button", { name: "Mute" }).click();
  await expect(page.getByRole("button", { name: "Unmute" })).toBeVisible();
  await page.getByRole("button", { name: "Hang up" }).click();
  await expect(screen.getByTestId("call-status")).toHaveText(/ended/i);
  await screen.getByRole("button", { name: "Close" }).click();
  await page.getByRole("button", { name: "Close" }).click();
  await page.reload();
  await expect(page.getByText("Jordan → Kitchen", { exact: true })).toBeVisible();

  // The owner's export includes intercom history but no SDP (network addresses).
  const exp = await (await page.request.get("/api/export")).json();
  expect(exp.intercom_messages.map((m: { body: string }) => m.body)).toEqual(["Dinner's ready!"]);
  expect(exp.intercom_replies.map((r: { reply: string }) => r.reply)).toEqual(["On my way"]);
  expect(exp.intercom_calls).toHaveLength(1);
  expect(JSON.stringify(exp.intercom_calls)).not.toMatch(/offer|answer"|v=0/);

  expect(consoleErrors).toEqual([]);
  await kiosk.close();
});
