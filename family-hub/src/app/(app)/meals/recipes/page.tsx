import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { requirePermission } from "@/lib/session";
import { createUserClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/shell/page-header";
import { RecipeBook } from "@/components/meals/recipes";

export const metadata = { title: "Recipes" };

export default async function RecipesPage() {
  const ctx = await requirePermission("meals", "view");
  const supabase = await createUserClient();
  const { data } = await supabase.from("recipes").select("id,title,notes,servings,source_url, recipe_ingredients(name,quantity,category,position)").eq("household_id", ctx.household.id).order("title");
  const recipes = (data ?? []).map((r) => ({ ...r, ingredients: [...r.recipe_ingredients].sort((a, b) => a.position - b.position) }));
  return (
    <>
      <Link href="/meals" className="mb-2 inline-flex items-center gap-1 text-sm font-semibold text-muted hover:text-ink"><ChevronLeft className="h-4 w-4" />Meal plan</Link>
      <PageHeader title="Recipes" subtitle="Your family's recipe book. Planned recipes can send their ingredients to a grocery list." />
      <RecipeBook recipes={recipes} canCreate={ctx.can("meals", "create")} canEdit={ctx.can("meals", "edit")} canDelete={ctx.can("meals", "delete")} />
    </>
  );
}
