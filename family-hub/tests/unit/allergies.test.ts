import { describe, expect, it } from "vitest";
import { allergyHits } from "@/lib/meals/allergies";

describe("allergyHits", () => {
  const fam = [{ name: "Leo", allergies: ["peanuts"] }, { name: "Maya", allergies: ["Shellfish", "egg"] }];
  it("matches singular/plural and case, at word starts", () => {
    expect(allergyHits(["Peanut butter", "Bread"], fam)).toEqual([{ memberName: "Leo", allergy: "peanuts", ingredient: "Peanut butter" }]);
    expect(allergyHits(["2 eggs"], fam).map((h) => h.memberName)).toEqual(["Maya"]);
    expect(allergyHits(["Shellfish stock"], fam)).toHaveLength(1);
  });
  it("doesn't match inside other words or very short allergies", () => {
    expect(allergyHits(["Eggplant"], [{ name: "X", allergies: ["egg"] }])).toHaveLength(1); // starts with "egg": flagged on purpose (better to over-warn)
    expect(allergyHits(["Nutmeg"], [{ name: "X", allergies: ["meg"] }])).toHaveLength(0);
    expect(allergyHits(["Oats"], [{ name: "X", allergies: ["oa"] }])).toHaveLength(0);
  });
});
