import { test, expect, makeHousehold, login, admin } from "./fixtures";

test("create a grocery list, add and tick items, see them on the dashboard widget", async ({ page, consoleErrors }) => {
  const h = await makeHousehold();
  await login(page, h.email, h.password);

  await page.goto("/lists");
  await page.getByRole("button", { name: "New list" }).click();
  const dlg = page.getByRole("dialog");
  await dlg.getByLabel("Name").fill("Groceries");
  await dlg.getByLabel("Type").selectOption("grocery");
  await dlg.getByRole("button", { name: "Create list" }).click();
  await page.waitForURL(/\/lists\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("heading", { name: "Groceries" })).toBeVisible();

  for (const [item, qty, aisle] of [["Milk", "2 L", "Dairy"], ["Apples", "6", "Produce"], ["Yogurt", "", "Dairy"]] as const) {
    await page.getByLabel("New item").fill(item);
    await page.getByLabel("Quantity").fill(qty);
    await page.getByLabel("Aisle").fill(aisle);
    await page.getByRole("button", { name: "Add" }).click();
    await expect(page.getByRole("checkbox", { name: `Tick off ${item}` })).toBeVisible();
  }
  // Grouped by aisle.
  await expect(page.getByRole("heading", { name: "Dairy" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Produce" })).toBeVisible();

  await page.getByRole("checkbox", { name: "Tick off Milk" }).click();
  await expect(page.getByText("Done (1)")).toBeVisible();
  await page.reload();
  await expect(page.getByText("Done (1)")).toBeVisible();

  // Dashboard widget shows open items and ticks them off.
  const { data: layout } = await admin.from("dashboard_layouts").select("id").eq("household_id", h.householdId).eq("is_default", true).single();
  await admin.from("dashboard_widgets").insert({ household_id: h.householdId, layout_id: layout!.id, widget_type: "lists", col_span: 4, row_span: 4, position: 99 });
  await page.goto("/home");
  const widget = page.getByRole("region", { name: "Groceries" });
  await expect(widget.getByText("2 to go")).toBeVisible();
  await widget.getByRole("checkbox", { name: "Tick off Apples" }).click();
  await expect(widget.getByText("1 to go")).toBeVisible();

  // Clear done items.
  await page.goto("/lists");
  await page.getByRole("link", { name: /Groceries/ }).click();
  await page.getByText("Done (2)").click();
  await page.getByRole("button", { name: "Clear done items" }).click();
  await expect(page.getByText(/Done \(/)).toBeHidden();
  await expect(page.getByRole("checkbox", { name: "Tick off Yogurt" })).toBeVisible();
  expect(consoleErrors).toEqual([]);
});
