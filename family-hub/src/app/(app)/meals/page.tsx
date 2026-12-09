import Link from "next/link";
import { BookOpen, ChevronLeft, ChevronRight, Refrigerator } from "lucide-react";
import { requirePermission } from "@/lib/session";
import { createUserClient } from "@/lib/supabase/server";
import { parseHouseholdSettings } from "@/lib/settings";
import { PageHeader } from "@/components/shell/page-header";
import { buttonVariants } from "@/components/ui/button";
import { MealPlanner, type PlanEntry } from "@/components/meals/planner";
import { addDaysYmd, weekDays, weekStart, type Slot } from "@/lib/meals/week";
import { allergyHits } from "@/lib/meals/allergies";

export const metadata = { title: "Meals" };
const today = (tz: string) => new Intl.DateTimeFormat("sv-SE", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

export default async function MealsPage({ searchParams }: { searchParams: Promise<{ week?: string }> }) {
  const ctx = await requirePermission("meals", "view");
  const supabase = await createUserClient();
  const ws = parseHouseholdSettings(ctx.household.settings).appearance.weekStartsOn;
  const now = today(ctx.household.timezone);
  const q = (await searchParams).week;
  const start = weekStart(q && /^\d{4}-\d{2}-\d{2}$/.test(q) ? q : now, ws);
  const days = weekDays(start);
  const [{ data: entries }, { data: recipes }, { data: lists }] = await Promise.all([
    supabase.from("meal_plan_entries").select("id,date,slot,title,notes,recipe_id, recipes(title, recipe_ingredients(name))").eq("household_id", ctx.household.id).gte("date", days[0]!).lte("date", days[6]!).order("created_at"),
    supabase.from("recipes").select("id,title").eq("household_id", ctx.household.id).order("title"),
    ctx.can("lists", "edit") ? supabase.from("lists").select("id,name").eq("household_id", ctx.household.id).eq("kind", "grocery").is("archived_at", null).order("position") : Promise.resolve({ data: [] }),
  ]);
  const people = ctx.members.filter((m) => m.kind === "person" && m.is_active && m.allergies.length).map((m) => ({ name: m.display_name, allergies: m.allergies }));
  const plan: PlanEntry[] = (entries ?? []).map((e) => {
    const ingredients = e.recipes?.recipe_ingredients.map((i) => i.name) ?? [];
    const hits = allergyHits([...ingredients, ...(e.title ? [e.title] : [])], people);
    return {
      id: e.id, date: e.date, slot: e.slot as Slot, title: e.recipes?.title ?? e.title ?? "Meal", recipeId: e.recipe_id, notes: e.notes,
      warnings: [...new Set(hits.map((h) => `${h.memberName}: ${h.allergy} (${h.ingredient})`))],
    };
  });
  const fmt = (ymd: string) => new Intl.DateTimeFormat("en", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(`${ymd}T12:00:00Z`));
  return (
    <>
      <PageHeader title="Meals" subtitle={`Week of ${fmt(days[0]!)}`}
        actions={<>
          <Link href={`/meals?week=${addDaysYmd(start, -7)}`} className={buttonVariants({ variant: "secondary", size: "icon" })} aria-label="Previous week"><ChevronLeft className="h-5 w-5" /></Link>
          <Link href="/meals" className={buttonVariants({ variant: "secondary" })}>This week</Link>
          <Link href={`/meals?week=${addDaysYmd(start, 7)}`} className={buttonVariants({ variant: "secondary", size: "icon" })} aria-label="Next week"><ChevronRight className="h-5 w-5" /></Link>
          <Link href="/meals/recipes" className={buttonVariants({ variant: "secondary" })}><BookOpen className="h-4 w-4" />Recipes</Link>
          <Link href="/meals/pantry" className={buttonVariants({ variant: "secondary" })}><Refrigerator className="h-4 w-4" />Pantry</Link>
        </>} />
      <MealPlanner days={days.map((d) => ({ date: d, label: fmt(d), isToday: d === now }))} entries={plan} recipes={recipes ?? []} groceryLists={lists ?? []}
        canCreate={ctx.can("meals", "create")} canEdit={ctx.can("meals", "edit")} canAddToList={ctx.can("lists", "edit")} />
      {people.length > 0 && <p className="mt-4 text-xs text-muted">Allergy warnings match the allergies on family profiles against ingredient names. They are a reminder to check, not a guarantee.</p>}
    </>
  );
}
