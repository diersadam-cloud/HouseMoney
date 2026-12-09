import { test, expect, makeHousehold, login, admin, pairDisplay } from "./fixtures";

const todayNY = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "America/New_York" }).format(new Date());

test("a display keeps working offline and syncs once when the connection returns", async ({ page, browser }) => {
  test.setTimeout(240_000);
  const h = await makeHousehold();
  await h.client.from("chores").insert({ household_id: h.householdId, title: "Water plants", assignee_member_id: h.ownerMemberId, frequency: "daily", start_date: todayNY(), requires_approval: false });
  await login(page, h.email, h.password);
  const { screen, context } = await pairDisplay(page, browser);
  // A scheduled announcement for while the display will be offline.
  const at = new Date(Date.now() + 100_000).toISOString();
  const { data: annId } = await h.client.rpc("send_spoken_announcement", { p_household_id: h.householdId, p_text: "Offline test announcement", p_scheduled_for: at });
  await screen.reload();
  await expect.poll(() => screen.evaluate(() => JSON.parse(localStorage.getItem("fh-snapshot") ?? "null")?.announcements?.length ?? 0), { timeout: 20_000 }).toBe(1);

  await context.setOffline(true);
  const offline = screen.getByTestId("offline-display");
  await expect(offline).toBeVisible({ timeout: 80_000 });
  await expect(offline).toContainText("Offline — showing information saved");
  await offline.getByRole("button", { name: "Done: Water plants" }).click();
  await expect(offline).toContainText("1 change(s) will sync");
  // The scheduled announcement plays from the snapshot.
  await expect(offline.getByRole("status")).toContainText("Offline test announcement", { timeout: 60_000 });

  await context.setOffline(false);
  await expect(offline).toBeHidden({ timeout: 40_000 });
  await expect.poll(async () => (await admin.from("chore_completions").select("id").eq("household_id", h.householdId)).data?.length, { timeout: 20_000 }).toBe(1);
  // Replaying the same queue again changes nothing.
  const log = (await admin.from("device_sync_log").select("client_action_id,result").eq("household_id", h.householdId)).data!;
  expect(log).toHaveLength(1);
  expect(log[0]!.result).toBe("ok");
  // When the server finally dispatches it, the display reports it as already played instead of repeating it.
  await admin.rpc("dispatch_announcement", { p_id: annId! });
  await expect.poll(async () => (await admin.from("announcement_deliveries").select("status,detail").eq("announcement_id", annId!).single()).data, { timeout: 70_000 })
    .toMatchObject({ status: "played", detail: expect.stringMatching(/Played while offline/) });
  await context.close();
});
