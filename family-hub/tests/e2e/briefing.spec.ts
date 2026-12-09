import { test, expect, makeHousehold, login, admin, pairDisplay } from "./fixtures";

const nyNow = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date());

test("the morning briefing opens on schedule on a display and on demand for members", async ({ page, browser, consoleErrors }) => {
  const h = await makeHousehold();
  const p = nyNow(); const get = (t: string) => p.find((x) => x.type === t)!.value;
  const today = `${get("year")}-${get("month")}-${get("day")}`;
  const { data: cal } = await h.client.from("calendars").select("id").eq("household_id", h.householdId).limit(1).single();
  const tomorrow = new Date(Date.parse(`${today}T12:00:00Z`) + 86400_000).toISOString().slice(0, 10);
  const ev = await h.client.from("calendar_events").insert({ household_id: h.householdId, calendar_id: cal!.id, title: "Recycling pickup", all_day: true, start_date: today, end_date: tomorrow,
    starts_at: `${today}T05:00:00Z`, ends_at: `${tomorrow}T05:00:00Z`, timezone: "America/New_York", created_by_member: h.ownerMemberId }); // December: New York is UTC-5
  expect(ev.error).toBeNull();
  await h.client.from("chores").insert({ household_id: h.householdId, title: "Water plants", assignee_member_id: h.ownerMemberId, frequency: "daily", start_date: today });
  await login(page, h.email, h.password);

  // Member view.
  await page.goto("/home");
  await page.getByRole("link", { name: "Today's briefing" }).click();
  const b = page.getByTestId("briefing");
  await expect(b.getByRole("region", { name: "Today" })).toContainText("All day — Recycling pickup");
  await expect(b.getByRole("region", { name: "Chores" })).toContainText("Jordan: Water plants");
  // No location set, so there is no weather section rather than a made-up one.
  await expect(b.getByRole("region", { name: "Weather" })).toHaveCount(0);

  // Display: schedule the briefing for now; it opens by itself.
  const { screen, context } = await pairDisplay(page, browser);
  const hhmm = `${get("hour")}:${get("minute")}`;
  await admin.from("devices").update({ settings: { briefingTime: hhmm, briefingSpeak: false } }).eq("household_id", h.householdId);
  await screen.reload();
  const overlay = screen.getByRole("dialog", { name: "Morning briefing" });
  await expect(overlay).toBeVisible({ timeout: 20_000 });
  await expect(overlay.getByRole("region", { name: "Today" })).toContainText("Recycling pickup");
  await overlay.getByRole("button", { name: "Close" }).click();
  await expect(overlay).toBeHidden();
  // Shown once per day; the button opens it again on demand.
  await screen.reload();
  await screen.waitForTimeout(1000);
  await expect(overlay).toBeHidden();
  await screen.getByRole("button", { name: "Briefing" }).click();
  await expect(overlay).toBeVisible();
  expect(consoleErrors).toEqual([]);
  await context.close();
});
