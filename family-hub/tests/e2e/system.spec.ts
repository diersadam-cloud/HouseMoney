import { test, expect, makeHousehold, login, admin, pairDisplay } from "./fixtures";

test("administrator dashboard: services, tablets, backups and application errors", async ({ page, browser }) => {
  const h = await makeHousehold();
  await login(page, h.email, h.password);
  const { screen } = await pairDisplay(page, browser, "Kitchen");
  await admin.from("system_heartbeats").upsert({ component: "worker", last_seen: new Date().toISOString(), info: { test: true } });
  const { data: b } = await admin.from("system_backups").insert({ status: "succeeded", kind: "manual", file_name: "[TEST] familyhub.tar.age", size_bytes: 12_345_678, target: "/backup", verified: true, finished_at: new Date().toISOString() }).select("id").single();

  // A tablet hits an uncaught error: it is reported to the server.
  await screen.evaluate(() => setTimeout(() => { throw new Error("[TEST] display widget crashed"); }, 0));
  await expect.poll(async () => (await admin.from("app_errors").select("source,path").ilike("message", "%[TEST] display widget crashed%")).data, { timeout: 15_000 }).toEqual([{ source: "client", path: "/display" }]);

  await page.goto("/settings");
  await page.getByRole("link", { name: "System & server" }).click();
  await expect(page.getByRole("heading", { name: "System & server" })).toBeVisible();
  await expect(page.getByTestId("checks")).toContainText("Database");
  await expect(page.getByTestId("checks")).toContainText(/Background worker.*last ran just now/);
  await expect(page.getByTestId("checks")).toContainText(/Backups.*verified/);
  await expect(page.getByTestId("tablets")).toContainText("Kitchen");
  await expect(page.getByTestId("tablets")).toContainText("Online");
  await expect(page.getByTestId("backups")).toContainText("succeeded");
  await expect(page.getByTestId("errors")).toContainText("[TEST] display widget crashed");
  await expect(page.getByTestId("resources")).toContainText("Database size");

  await admin.from("system_backups").delete().eq("id", b!.id);
  await admin.from("app_errors").delete().ilike("message", "%[TEST] display widget crashed%");
});
