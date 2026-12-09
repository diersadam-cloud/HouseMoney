import { test, expect, makeHousehold, login, admin, pairDisplay } from "./fixtures";

const ny = (offsetMin: number) => {
  const p = new Intl.DateTimeFormat("en-GB", { timeZone: "America/New_York", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(Date.now() + offsetMin * 60_000));
  return `${p.find((x) => x.type === "hour")!.value}:${p.find((x) => x.type === "minute")!.value}`;
};
const final = /Played|Failed/;

test("spoken announcements reach a tablet, report playback, and respect quiet hours", async ({ page, browser, consoleErrors }) => {
  const h = await makeHousehold();
  await login(page, h.email, h.password);
  const { screen, context } = await pairDisplay(page, browser);
  await expect.poll(async () => (await admin.from("devices").select("last_seen_at").eq("household_id", h.householdId).single()).data?.last_seen_at).not.toBeNull();

  await page.goto("/intercom");
  await page.getByRole("link", { name: "Spoken announcements" }).click();
  await page.getByLabel("What to say").fill("Dinner is ready");
  await page.getByRole("button", { name: "Announce now" }).click();
  await expect(page.getByText("Sent. Playback status appears below.")).toBeVisible();
  // The tablet shows it while speaking, then reports the result.
  await expect(screen.getByTestId("spoken-announcement")).toContainText("Dinner is ready", { timeout: 20_000 });
  await expect.poll(async () => { await page.reload(); return page.getByTestId("spoken-history").first().textContent(); }, { timeout: 60_000 }).toMatch(final);

  // Quiet hours on all devices: a normal announcement is held back; an urgent one plays.
  await admin.from("device_policies").upsert({ household_id: h.householdId, policy: { announcements: { quietStart: ny(-10), quietEnd: ny(60), rate: 1, chime: true, voice: null } } });
  await screen.reload();
  await expect.poll(async () => (await admin.from("devices").select("last_seen_at").eq("household_id", h.householdId).single()).data?.last_seen_at).not.toBeNull();
  for (const [text, pri] of [["Quiet test", "normal"], ["Urgent test", "urgent"]] as const) {
    await page.getByLabel("What to say").fill(text);
    await page.getByLabel("Priority").selectOption(pri);
    await page.getByRole("button", { name: "Announce now" }).click();
    await expect(page.getByLabel("What to say")).toHaveValue(""); // cleared once the server accepted it
  }
  const status = async (text: string) => {
    const { data: a } = await admin.from("announcements").select("id").eq("household_id", h.householdId).eq("text", text).maybeSingle();
    if (!a) return null;
    return (await admin.from("announcement_deliveries").select("status").eq("announcement_id", a.id).maybeSingle()).data?.status ?? null;
  };
  await expect.poll(() => status("Quiet test"), { timeout: 60_000 }).toBe("skipped_quiet");
  await expect.poll(() => status("Urgent test"), { timeout: 60_000 }).toMatch(/played|failed/);
  await page.reload();
  await expect(page.getByTestId("spoken-history")).toContainText("Kitchen: Quiet hours");

  expect(consoleErrors).toEqual([]);
  await context.close();
});
