import { test, expect, makeHousehold, login, admin } from "./fixtures";

// Headless Chromium can't register with a real push service, so a subscription is saved
// through the same database function the browser flow uses; delivery is covered in tests/db/push.test.ts.
test("notification settings: devices, categories and a test notification", async ({ page, consoleErrors }) => {
  const h = await makeHousehold();
  await login(page, h.email, h.password);
  await page.goto("/settings");
  await page.getByRole("navigation", { name: "Settings" }).getByRole("link", { name: "Notifications" }).click();
  await expect(page.getByRole("heading", { name: "Notifications", level: 1 })).toBeVisible();
  await expect(page.getByText("No devices yet.")).toBeVisible();
  await expect(page.getByRole("button", { name: /notifications on this device|Turn on for this device/ })).toBeVisible();

  await h.client.rpc("save_push_subscription", { p_household_id: h.householdId, p_endpoint: `https://push.example.test/${Date.now()}`, p_p256dh: "BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM", p_auth: "tBHItJI5svbpez7KI4CCXg", p_user_agent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari/604.1" });
  await page.reload();
  const device = page.getByTestId("push-device");
  await expect(device).toContainText("Safari on iPhone/iPad");
  await expect(device).toContainText("Nothing sent yet");
  await device.getByLabel("Chores and reward approvals").uncheck();
  await expect(device.getByLabel("Chores and reward approvals")).not.toBeChecked();
  await expect.poll(async () => (await admin.from("push_subscriptions").select("categories").eq("household_id", h.householdId).single()).data!.categories).not.toContain("chores");

  await page.getByRole("button", { name: "Send a test" }).click();
  await expect(page.getByText(/Test sent/)).toBeVisible();
  const { data: n } = await admin.from("notifications").select("id").eq("household_id", h.householdId).eq("category", "test").single();
  const { data: job } = await admin.from("jobs").select("kind").eq("idempotency_key", `push:${n!.id}`).single();
  expect(job!.kind).toBe("push.deliver");

  await device.getByRole("button", { name: "Remove this device" }).click();
  await expect(page.getByText("No devices yet.")).toBeVisible();
  expect(consoleErrors).toEqual([]);
});
