import { test, expect, makeHousehold, login, admin } from "./fixtures";

test("plan a recurring house job, mark it done with a cost, and see the next due date", async ({ page, consoleErrors }) => {
  const h = await makeHousehold();
  await login(page, h.email, h.password);
  await page.goto("/house");
  await page.getByRole("button", { name: "New house job" }).click();
  const dlg = page.getByRole("dialog");
  await dlg.getByLabel("Job").fill("Test smoke alarms");
  await dlg.getByLabel("Where", { exact: false }).fill("Hallway");
  await dlg.getByLabel("How often").selectOption({ label: "Every 6 months" });
  await dlg.getByRole("button", { name: "Add job" }).click();
  await expect(dlg).toBeHidden();
  const job = page.getByTestId("job-Test smoke alarms");
  await expect(job).toContainText("Hallway · Every 6 months");
  await expect(job).toContainText("Due today");

  // Due today, so it's on the briefing and the widget.
  await page.goto("/briefing");
  await expect(page.getByRole("region", { name: "Around the house" })).toContainText("Due: Test smoke alarms");

  await page.goto("/house");
  await job.getByRole("button", { name: "Done" }).click();
  await page.getByRole("dialog").getByLabel("Cost", { exact: false }).fill("12.50");
  await page.getByRole("dialog").getByLabel("Notes", { exact: false }).fill("Replaced two batteries");
  await page.getByRole("dialog").getByRole("button", { name: "Mark done" }).click();
  await expect(job).toContainText("Due in 18");  // ~182 days; check prefix only
  await job.getByText("History").click();
  await expect(job).toContainText("Jordan · $12.50 · Replaced two batteries");
  const { data } = await admin.from("maintenance_tasks").select("next_due").eq("household_id", h.householdId).single();
  expect(Date.parse(data!.next_due) - Date.now()).toBeGreaterThan(170 * 86400_000);
  expect(consoleErrors).toEqual([]);
});
