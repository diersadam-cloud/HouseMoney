import { test, expect, makeHousehold, login } from "./fixtures";

test("pantry: stock, running low to the grocery list, and what can we make", async ({ page, consoleErrors }) => {
  const h = await makeHousehold();
  await h.client.from("lists").insert({ household_id: h.householdId, name: "Groceries", kind: "grocery" });
  const { data: r } = await h.client.from("recipes").insert({ household_id: h.householdId, title: "Omelette" }).select("id").single();
  await h.client.from("recipe_ingredients").insert(["Eggs", "Cheese", "Butter", "Salt"].map((name, position) => ({ recipe_id: r!.id, household_id: h.householdId, name, position })));
  await login(page, h.email, h.password);
  await page.goto("/meals");
  await page.getByRole("link", { name: "Pantry" }).click();
  for (const [item, where] of [["Eggs", "fridge"], ["Cheddar cheese", "fridge"]] as const) {
    await page.getByLabel("Item", { exact: true }).fill(item);
    await page.getByLabel("Where", { exact: true }).selectOption(where);
    await page.getByRole("button", { name: "Add", exact: true }).click();
    await expect(page.getByTestId(`pantry-${item}`)).toBeVisible();
  }
  const idea = page.getByTestId("make-Omelette");
  await expect(idea).toContainText("67% at home");
  await expect(idea).toContainText("Missing: Butter");
  await idea.getByRole("button", { name: "Add missing to list" }).click();
  await expect(page.getByText("Added 1 to the grocery list.")).toBeVisible();

  await page.getByTestId("pantry-Eggs").getByRole("button", { name: "Running low" }).click();
  await expect(page.getByText("Eggs added to the grocery list.")).toBeVisible();
  await expect(page.getByTestId("pantry-Eggs").getByRole("button", { name: "Running low" })).toHaveCount(0); // now shown as a badge

  // Ticking eggs off the grocery list restocks them.
  await page.goto("/lists");
  await page.getByRole("link", { name: /Groceries/ }).click();
  await page.getByRole("checkbox", { name: "Tick off Eggs" }).click();
  await expect(page.getByText("Done (1)")).toBeVisible();
  // The tick shows at once; wait until the server has saved it before checking the pantry.
  await expect(async () => {
    await page.goto("/meals/pantry");
    // Restocked: the "Running low" badge is gone and the button to report it is back.
    await expect(page.getByTestId("pantry-Eggs").getByRole("button", { name: "Running low" })).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 20_000 });
  expect(consoleErrors).toEqual([]);
});
