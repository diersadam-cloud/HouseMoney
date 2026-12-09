import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { requirePermission } from "@/lib/session";
import { createUserClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/shell/page-header";
import { Pantry } from "@/components/meals/pantry";
import { rankRecipes } from "@/lib/meals/pantry";

export const metadata = { title: "Pantry" };

export default async function PantryPage() {
  const ctx = await requirePermission("meals", "view");
  const supabase = await createUserClient();
  const [{ data: items }, { data: recipes }, { data: lists }] = await Promise.all([
    supabase.from("pantry_items").select("id,name,quantity,category,location,low").eq("household_id", ctx.household.id).order("name"),
    supabase.from("recipes").select("id,title, recipe_ingredients(name)").eq("household_id", ctx.household.id),
    ctx.can("lists", "edit") ? supabase.from("lists").select("id,name").eq("household_id", ctx.household.id).eq("kind", "grocery").is("archived_at", null).order("position") : Promise.resolve({ data: [] }),
  ]);
  const matches = rankRecipes((recipes ?? []).map((r) => ({ id: r.id, title: r.title, ingredients: r.recipe_ingredients.map((i) => i.name) })), items ?? []);
  return (
    <>
      <Link href="/meals" className="mb-2 inline-flex items-center gap-1 text-sm font-semibold text-muted hover:text-ink"><ChevronLeft className="h-4 w-4" />Meal plan</Link>
      <PageHeader title="Pantry" subtitle="What's at home. Groceries you tick off are added here automatically." />
      <Pantry items={items ?? []} lists={lists ?? []} matches={matches} canEdit={ctx.can("meals", "edit")} canList={ctx.can("lists", "edit")} />
    </>
  );
}
