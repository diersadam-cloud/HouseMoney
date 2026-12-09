/**
 * "What can we make?": ranks recipes by how many of their ingredients are in the pantry.
 * Matching is by words (singular/plural, case), so "2 large eggs" matches "Eggs".
 * Staples almost every kitchen has (salt, pepper, water, oil) don't count against a recipe.
 */
const STAPLES = new Set(["salt", "pepper", "black pepper", "water", "oil", "olive oil", "vegetable oil", "cooking spray", "ice"]);
const norm = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z\s]/g, " ").replace(/\s+/g, " ").trim();
const singular = (w: string) => (w.endsWith("ies") ? `${w.slice(0, -3)}y` : w.endsWith("oes") ? w.slice(0, -2) : w.endsWith("es") && /(ch|sh|x|s)es$/.test(w) ? w.slice(0, -2) : w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w);
const words = (s: string) => norm(s).split(" ").filter((w) => w.length > 1).map(singular);

/** True when every word of the pantry item appears in the ingredient (or vice versa). */
export function matches(ingredient: string, pantryItem: string): boolean {
  const a = new Set(words(ingredient)), b = words(pantryItem);
  if (!b.length) return false;
  if (b.every((w) => a.has(w))) return true;
  const bs = new Set(b), aw = [...a];
  return aw.length > 0 && aw.every((w) => bs.has(w));
}

export const isStaple = (ingredient: string) => STAPLES.has(norm(ingredient));

export interface RecipeMatch { id: string; title: string; have: string[]; missing: string[]; score: number }

export function rankRecipes(recipes: { id: string; title: string; ingredients: string[] }[], pantry: { name: string; low: boolean }[]): RecipeMatch[] {
  const stocked = pantry.filter((p) => !p.low).map((p) => p.name);
  return recipes
    .map((r) => {
      const needed = r.ingredients.filter((i) => !isStaple(i));
      const have = needed.filter((i) => stocked.some((p) => matches(i, p)));
      const missing = needed.filter((i) => !have.includes(i));
      return { id: r.id, title: r.title, have, missing, score: needed.length ? have.length / needed.length : 0 };
    })
    .filter((m) => m.have.length > 0)
    .sort((x, y) => y.score - x.score || x.missing.length - y.missing.length || x.title.localeCompare(y.title));
}
