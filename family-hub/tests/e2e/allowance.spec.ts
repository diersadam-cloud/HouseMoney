import { test, expect, makeHousehold, login } from "./fixtures";

test("bonus points, convert to money and screen time, record payouts", async ({ page, consoleErrors }) => {
  const h = await makeHousehold();
  await h.client.from("members").insert({ household_id: h.householdId, display_name: "Riley", role: "child", kind: "person", color: "#3a5f86" });
  await login(page, h.email, h.password);
  await page.goto("/chores");
  const panel = page.getByTestId("allowance");
  const riley = panel.getByTestId("allowance-Riley");

  await panel.getByLabel("Money per point").fill("0.25");
  await panel.getByLabel("Minutes per point").fill("3");
  await panel.getByRole("button", { name: "Save rates" }).click();
  await expect(panel.getByText("Rates saved.")).toBeVisible();

  const save = async (what: string, amount: string, reason?: string, ok = true) => {
    await panel.getByLabel("Person").selectOption({ label: "Riley" });
    await panel.getByLabel("What").selectOption({ label: what });
    await panel.getByLabel("Amount").fill(amount);
    if (reason) await panel.getByLabel("Reason").fill(reason);
    await panel.getByRole("button", { name: "Save", exact: true }).click();
    // A successful save clears the amount; wait for it so the next entry isn't wiped mid-request.
    if (ok) await expect(panel.getByLabel("Amount")).toHaveValue("");
  };
  await save("Bonus points", "20", "Raked the leaves");
  await expect(riley).toContainText("⭐ 20");
  await save("Turn points into money", "8");
  await expect(panel.getByText("Riley turned 8 points into $2.00.")).toBeVisible();
  await save("Turn points into screen time", "10");
  await expect(riley).toContainText("📺 30 min");
  await save("Record money paid out", "1.5", "Corner shop");
  await save("Record screen time used", "10");
  await expect(riley).toContainText("⭐ 2");
  await expect(riley).toContainText("💰 $0.50");
  await expect(riley).toContainText("📺 20 min");
  await save("Turn points into money", "5", undefined, false);
  await expect(panel.getByText(/Not enough points/)).toBeVisible();

  await panel.getByText("History").click();
  await expect(panel.getByText("+20 points · Raked the leaves")).toBeVisible();
  await expect(panel.getByText("−$1.50 · Corner shop")).toBeVisible();
  const exp = await (await page.request.get("/api/export")).json();
  expect(exp.allowance_ledger).toHaveLength(4);
  expect(exp.point_adjustments.map((a: { kind: string }) => a.kind).sort()).toEqual(["bonus", "conversion", "conversion"]);
  expect(exp.allowance_settings[0]).toMatchObject({ money_per_point: 0.25, minutes_per_point: 3 });
  expect(consoleErrors).toEqual([]);
});
