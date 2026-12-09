import { test, expect, makeHousehold, login, admin } from "./fixtures";

test("save a recipe, plan it, see an allergy warning, and send ingredients to the grocery list", async ({ page, consoleErrors }) => {
  const h = await makeHousehold();
  await h.client.from("members").insert({ household_id: h.householdId, display_name: "Leo", role: "child", kind: "person", color: "#a3780f", allergies: ["peanuts"] });
  const { data: list } = await h.client.from("lists").insert({ household_id: h.householdId, name: "Groceries", kind: "grocery" }).select("id").single();
  await h.client.from("list_items").insert({ list_id: list!.id, household_id: h.householdId, title: "Rice noodles" });
  await login(page, h.email, h.password);

  await page.goto("/meals/recipes");
  await page.getByRole("button", { name: "New recipe" }).click();
  const dlg = page.getByRole("dialog");
  await dlg.getByLabel("Recipe", { exact: true }).fill("Pad thai");
  const ingredients = [["Rice noodles", "250 g", "Pantry"], ["Peanut butter", "2 tbsp", "Pantry"], ["Limes", "2", "Produce"]];
  for (const [i, [name, qty, aisle]] of ingredients.entries()) {
    if (i > 0) await dlg.getByRole("button", { name: "Add ingredient" }).click();
    await dlg.getByLabel(`Ingredient ${i + 1}`, { exact: true }).fill(name!);
    await dlg.getByLabel(`Amount ${i + 1}`, { exact: true }).fill(qty!);
    await dlg.getByLabel(`Aisle ${i + 1}`, { exact: true }).fill(aisle!);
  }
  await dlg.getByRole("button", { name: "Add recipe" }).click();
  await expect(dlg).toBeHidden();
  await expect(page.getByRole("heading", { name: "Pad thai" })).toBeVisible();

  // Plan it for today's dinner; the allergy on Leo's profile is flagged.
  await page.goto("/meals");
  const today = page.locator("li[data-today]");
  await today.getByRole("button", { name: /Add a meal/ }).click();
  await page.getByRole("dialog").getByLabel("Recipe", { exact: true }).selectOption({ label: "Pad thai" });
  await page.getByRole("dialog").getByRole("button", { name: "Add to plan" }).click();
  await expect(today.getByText("Pad thai")).toBeVisible();
  await expect(today.getByText("Leo: peanuts (Peanut butter)")).toBeVisible();

  // Ingredients go to the grocery list; the one already there is skipped.
  await page.getByRole("button", { name: "Add ingredients" }).click();
  await expect(page.getByText("Added 2 items.", { exact: false })).toBeVisible();
  const { data: items } = await admin.from("list_items").select("title,quantity,category").eq("list_id", list!.id).order("title");
  expect(items).toEqual([
    { title: "Limes", quantity: "2", category: "Produce" },
    { title: "Peanut butter", quantity: "2 tbsp", category: "Pantry" },
    { title: "Rice noodles", quantity: null, category: null },
  ]);
  await page.getByRole("button", { name: "Add ingredients" }).click();
  await expect(page.getByText(/Nothing new to add/)).toBeVisible();

  // Dashboard widget shows tonight's dinner.
  const { data: layout } = await admin.from("dashboard_layouts").select("id").eq("household_id", h.householdId).eq("is_default", true).single();
  await admin.from("dashboard_widgets").insert({ household_id: h.householdId, layout_id: layout!.id, widget_type: "meals", col_span: 4, row_span: 3, position: 99 });
  await page.goto("/home");
  await expect(page.getByRole("region", { name: "Today" }).getByText("Pad thai")).toBeVisible();
  expect(consoleErrors).toEqual([]);
});
