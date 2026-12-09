/**
 * Flags ingredients that mention an allergy recorded on a family member's profile.
 * Plain word matching on the household's own data: it is a reminder to check, not a
 * safety guarantee (it can't know that, say, pesto contains nuts unless "nut" is written).
 */
export interface AllergyHit { memberName: string; allergy: string; ingredient: string }

const norm = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").trim();
// "peanuts" should match "peanut butter" and "Peanut" should match "peanuts".
const stem = (s: string) => norm(s).replace(/(es|s)$/, "");

export function allergyHits(ingredients: string[], members: { name: string; allergies: string[] }[]): AllergyHit[] {
  const hits: AllergyHit[] = [];
  for (const m of members) {
    for (const a of m.allergies) {
      const key = stem(a);
      if (key.length < 3) continue;
      const re = new RegExp(`(^|[^a-z])${key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`);
      for (const ing of ingredients) if (re.test(norm(ing))) hits.push({ memberName: m.name, allergy: a, ingredient: ing });
    }
  }
  return hits;
}
