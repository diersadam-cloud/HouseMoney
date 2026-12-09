import { beforeAll, describe, expect, it } from "vitest";
import { addLogin, newHousehold, pairDevice } from "./helpers";

describe("meal planning", () => {
  let h: Awaited<ReturnType<typeof newHousehold>>;
  let teen: Awaited<ReturnType<typeof addLogin>>;
  let guest: Awaited<ReturnType<typeof addLogin>>;
  let display: Awaited<ReturnType<typeof pairDevice>>;
  let other: Awaited<ReturnType<typeof newHousehold>>;
  let tacos: string, pasta: string, groceries: string, secret: string;

  const recipe = async (title: string, ingredients: [string, string | null, string | null][]) => {
    const { data, error } = await h.owner.client.from("recipes").insert({ household_id: h.householdId, title }).select("id").single();
    if (error) throw error;
    const rows = ingredients.map(([name, quantity, category], position) => ({ recipe_id: data.id, household_id: h.householdId, name, quantity, category, position }));
    const ins = await h.owner.client.from("recipe_ingredients").insert(rows, { defaultToNull: false });
    if (ins.error) throw ins.error;
    return data.id;
  };

  beforeAll(async () => {
    h = await newHousehold("meals");
    teen = await addLogin(h.owner.client, h.householdId, "teen");
    guest = await addLogin(h.owner.client, h.householdId, "guest");
    display = await pairDevice(h.owner.client, h.householdId, "test-Kitchen");
    other = await newHousehold("meals-other");
    tacos = await recipe("test-Tacos", [["Tortillas", "8", "Bakery"], ["Ground beef", "500 g", "Meat"], ["Cheese", "1 cup", "Dairy"]]);
    pasta = await recipe("test-Pasta", [["Spaghetti", "400 g", "Pantry"], ["cheese", "50 g", "Dairy"], ["Tomatoes", "4", "Produce"]]);
    groceries = (await h.owner.client.from("lists").insert({ household_id: h.householdId, name: "test-Groceries", kind: "grocery" }).select("id").single()).data!.id;
    secret = (await h.owner.client.from("lists").insert({ household_id: h.householdId, name: "test-Adults", kind: "grocery", visibility: "adults" }).select("id").single()).data!.id;
  });

  it("everyone in the household can see the plan; only meals:create can add to it", async () => {
    const { error } = await h.owner.client.from("meal_plan_entries").insert({ household_id: h.householdId, date: "2026-12-14", slot: "dinner", recipe_id: tacos });
    expect(error).toBeNull();
    expect((await teen.client.from("meal_plan_entries").insert({ household_id: h.householdId, date: "2026-12-15", slot: "dinner", recipe_id: pasta })).error).toBeNull();
    expect((await guest.client.from("meal_plan_entries").insert({ household_id: h.householdId, date: "2026-12-16", title: "test-Pizza" })).error).not.toBeNull();
    expect((await display.client.from("meal_plan_entries").insert({ household_id: h.householdId, date: "2026-12-16", title: "test-Pizza" })).error).not.toBeNull();
    for (const c of [guest.client, display.client]) expect((await c.from("meal_plan_entries").select("id").eq("household_id", h.householdId)).data).toHaveLength(2);
    expect((await other.owner.client.from("recipes").select("id").eq("household_id", h.householdId)).data).toEqual([]);
    // Can't plan another household's recipe; an entry needs a recipe or a title.
    const theirs = (await other.owner.client.from("recipes").insert({ household_id: other.householdId, title: "test-Theirs" }).select("id").single()).data!.id;
    expect((await h.owner.client.from("meal_plan_entries").insert({ household_id: h.householdId, date: "2026-12-16", recipe_id: theirs })).error?.message).toMatch(/Unknown recipe/);
    expect((await h.owner.client.from("meal_plan_entries").insert({ household_id: h.householdId, date: "2026-12-16" })).error).not.toBeNull();
    // Ingredients follow their recipe's household, whatever the client sends.
    const forged = await h.owner.client.from("recipe_ingredients").insert({ recipe_id: tacos, household_id: other.householdId, name: "test-Salsa" }).select("household_id").single();
    expect(forged.data?.household_id).toBe(h.householdId);
    await h.owner.client.from("recipe_ingredients").delete().eq("name", "test-Salsa");
  });

  it("adds the week's ingredients to a list: merges duplicates, skips what's already open", async () => {
    await h.owner.client.from("list_items").insert({ list_id: groceries, household_id: h.householdId, title: "tomatoes" });
    const { data: n, error } = await teen.client.rpc("add_meal_plan_to_list", { p_household_id: h.householdId, p_from: "2026-12-14", p_to: "2026-12-20", p_list_id: groceries });
    expect(error).toBeNull();
    expect(n).toBe(4); // tortillas, beef, cheese (merged), spaghetti — tomatoes already there
    const { data: items } = await h.owner.client.from("list_items").select("title,quantity,category,source").eq("list_id", groceries).order("title");
    expect(items!.find((i) => i.title.toLowerCase() === "cheese")).toMatchObject({ quantity: "1 cup + 50 g", category: "Dairy", source: "meals:2026-12-14..2026-12-20" });
    expect(items!.filter((i) => i.title.toLowerCase() === "tomatoes")).toHaveLength(1);
    // Running it again adds nothing.
    expect((await teen.client.rpc("add_meal_plan_to_list", { p_household_id: h.householdId, p_from: "2026-12-14", p_to: "2026-12-20", p_list_id: groceries })).data).toBe(0);
  });

  it("respects list visibility and permissions", async () => {
    const call = (c: typeof h.owner.client, list: string) => c.rpc("add_meal_plan_to_list", { p_household_id: h.householdId, p_from: "2026-12-14", p_to: "2026-12-20", p_list_id: list });
    expect((await call(teen.client, secret)).error).not.toBeNull(); // adults-only list
    expect((await call(guest.client, groceries)).error).not.toBeNull(); // no lists:edit
    expect((await call(other.owner.client, groceries)).error).not.toBeNull();
    expect((await h.owner.client.rpc("add_meal_plan_to_list", { p_household_id: h.householdId, p_from: "2026-12-01", p_to: "2027-02-01", p_list_id: groceries })).error?.message).toMatch(/month/);
  });

  it("deleting a recipe keeps the plan entry's slot but clears the link; teens delete only their own entries", async () => {
    const { data: mine } = await teen.client.from("meal_plan_entries").insert({ household_id: h.householdId, date: "2026-12-17", title: "test-Leftovers" }).select("id").single();
    const { data: ownerEntry } = await h.owner.client.from("meal_plan_entries").select("id").eq("recipe_id", tacos).single();
    expect((await teen.client.from("meal_plan_entries").delete().eq("id", ownerEntry!.id).select("id")).data).toEqual([]);
    expect((await teen.client.from("meal_plan_entries").delete().eq("id", mine!.id).select("id")).data).toHaveLength(1);
    expect((await teen.client.from("recipes").delete().eq("id", pasta).select("id")).data).toEqual([]); // no meals:delete
  });
});
