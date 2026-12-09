import { test, expect, makeHousehold, login, admin, pairDisplay } from "./fixtures";

test("a kid ticks off a picture routine on the display and earns the bonus", async ({ page, browser, consoleErrors }) => {
  const h = await makeHousehold();
  await h.client.from("members").insert({ household_id: h.householdId, display_name: "Riley", role: "child", kind: "person", color: "#3a5f86" });
  await login(page, h.email, h.password);

  await page.goto("/chores/manage");
  await page.getByRole("button", { name: "New routine" }).click();
  const dlg = page.getByRole("dialog");
  await dlg.getByLabel("For", { exact: true }).selectOption({ label: "Riley" });
  for (const d of ["Sun", "Sat"]) await dlg.getByRole("button", { name: d, exact: true }).click(); // every day, so it's due today
  await dlg.getByLabel("Bonus points for finishing").fill("4");
  await dlg.getByRole("button", { name: "Add routine" }).click();
  await expect(dlg).toBeHidden();
  await expect(page.getByText("Morning · Riley")).toBeVisible();
  await expect(page.getByText("3 steps · Every day · 4 bonus points")).toBeVisible();

  const { data: layout } = await admin.from("dashboard_layouts").select("id").eq("household_id", h.householdId).eq("is_default", true).single();
  await admin.from("dashboard_widgets").insert({ household_id: h.householdId, layout_id: layout!.id, widget_type: "routines", col_span: 8, row_span: 5, position: 99 });
  const { screen, context } = await pairDisplay(page, browser);

  const routine = screen.getByTestId("routine-Morning");
  for (const step of ["1. Brush teeth", "2. Get dressed", "3. Pack backpack"]) {
    await routine.getByRole("checkbox", { name: step }).click();
    await expect(routine.getByRole("checkbox", { name: step })).toHaveAttribute("aria-checked", "true");
  }
  await expect(routine.getByRole("status")).toHaveText(/All done! \+4 points/);

  // "All done" shows immediately; the last tick may still be saving, so wait for the server's total.
  await expect(async () => {
    await page.goto("/chores");
    await expect(page.getByTestId("points").getByText("4")).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 20_000 });
  expect(consoleErrors).toEqual([]);
  await context.close();
});
