import { describe, expect, it } from "vitest";
import { matches, rankRecipes } from "@/lib/meals/pantry";

describe("pantry matching", () => {
  it("matches words regardless of plural, case and extra words", () => {
    expect(matches("2 large eggs", "Eggs")).toBe(true);
    expect(matches("Tortillas", "flour tortilla")).toBe(true);
    expect(matches("Cherry tomatoes", "Tomatoes")).toBe(true);
    expect(matches("Berries", "berry")).toBe(true);
    expect(matches("Peanut butter", "Butter")).toBe(true); // word match; a reminder to check, not a guarantee
    expect(matches("Milk", "Coconut milk")).toBe(true);
    expect(matches("Rice", "Rice noodles")).toBe(true);
    expect(matches("Cheese", "Eggs")).toBe(false);
  });
  it("ranks recipes by share of ingredients at home, ignoring staples and low items", () => {
    const recipes = [
      { id: "tacos", title: "Tacos", ingredients: ["Tortillas", "Ground beef", "Cheese", "Salt"] },
      { id: "omelette", title: "Omelette", ingredients: ["Eggs", "Cheese", "Butter", "Pepper"] },
      { id: "curry", title: "Curry", ingredients: ["Chicken", "Coconut milk"] },
    ];
    const pantry = [{ name: "Eggs", low: false }, { name: "Cheddar cheese", low: false }, { name: "Butter", low: true }, { name: "Flour tortillas", low: false }];
    const r = rankRecipes(recipes, pantry);
    expect(r.map((x) => x.id)).toEqual(["omelette", "tacos"]); // curry: nothing at home
    expect(r[0]).toMatchObject({ have: ["Eggs", "Cheese"], missing: ["Butter"] }); // butter is running low
    expect(r[1]!.missing).toEqual(["Ground beef"]); // salt doesn't count
  });
});
