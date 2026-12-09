/**
 * Creates ONE clearly labelled development household on the LOCAL Supabase stack, so
 * you can click around without typing everything in. Never runs against a non-local
 * database. Everything it creates is named "[DEV FIXTURE] …" and is removed by
 * `pnpm db:reset`. Production deployments never contain this data.
 *
 *   pnpm db:fixtures
 */
import { randomBytes } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
if (!/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(url) || process.env.APP_ENV === "production") {
  console.error("Refusing to create fixtures: NEXT_PUBLIC_SUPABASE_URL is not a local stack.");
  process.exit(1);
}
const admin = createClient<Database>(url, process.env.SUPABASE_SECRET_KEY!, { auth: { persistSession: false } });

async function main() {
  const email = `dev-owner-${randomBytes(3).toString("hex")}@example.test`;
  const password = randomBytes(12).toString("base64url");
  const { error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw error;
  const owner = createClient<Database>(url, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, { auth: { persistSession: false } });
  await owner.auth.signInWithPassword({ email, password });
  const { data: hh, error: e1 } = await owner.rpc("create_household", { p_name: "[DEV FIXTURE] Rivera household", p_timezone: "America/Chicago", p_owner_name: "Alex" });
  if (e1) throw e1;
  await owner.rpc("complete_onboarding", { p_household_id: hh! });
  const { data: people, error: em } = await owner.from("members").insert([
    { household_id: hh!, display_name: "Sam", role: "adult", kind: "person", color: "#b5674a" },
    { household_id: hh!, display_name: "Maya", role: "teen", kind: "person", color: "#3a5f86", birthday: "2012-03-14" },
    { household_id: hh!, display_name: "Leo", role: "child", kind: "person", color: "#a3780f", birthday: "2017-09-02", allergies: ["peanuts"] },
    { household_id: hh!, display_name: "Biscuit", role: "guest", kind: "pet", species: "Dog", color: "#7a5c48" },
  ], { defaultToNull: false }).select("id,display_name");
  if (em || !people) throw em ?? new Error("Could not create fixture members");
  const id = (n: string) => people!.find((p) => p.display_name === n)!.id;
  const { data: cal } = await owner.from("calendars").select("id").eq("household_id", hh!).single();
  const { data: me } = await owner.from("members").select("id").eq("household_id", hh!).eq("role", "owner").single();
  const day = (offset: number, hh24: number, mm = 0) => {
    const d = new Date();
    d.setDate(d.getDate() + offset);
    d.setHours(hh24, mm, 0, 0);
    return d.toISOString();
  };
  const ev = (title: string, offset: number, h: number, dur: number, extra: Record<string, unknown> = {}) => ({
    household_id: hh!, calendar_id: cal!.id, title: `[DEV] ${title}`, starts_at: day(offset, h), ends_at: new Date(new Date(day(offset, h)).getTime() + dur * 60_000).toISOString(), timezone: "America/Chicago", created_by_member: me!.id, ...extra,
  });
  const { data: events, error: e2 } = await owner.from("calendar_events").insert([
    ev("Soccer practice", 1, 17, 90, { rrule: "FREQ=WEEKLY;BYDAY=TU,TH", recurrence_end: null }),
    ev("Dentist", 2, 9, 60, { location: "Main St Dental" }),
    ev("Piano lesson", 3, 16, 45),
    ev("Parent-teacher conference", 4, 15, 30),
    ev("Vet checkup", 6, 11, 30),
  ], { defaultToNull: false }).select("id,title");
  if (e2) throw e2;
  const eid = (t: string) => events!.find((e) => e.title === `[DEV] ${t}`)!.id;
  await owner.from("event_members").insert([
    { event_id: eid("Soccer practice"), member_id: id("Maya"), household_id: hh! },
    { event_id: eid("Dentist"), member_id: id("Leo"), household_id: hh! },
    { event_id: eid("Piano lesson"), member_id: id("Maya"), household_id: hh! },
    { event_id: eid("Vet checkup"), member_id: id("Biscuit"), household_id: hh! },
  ]);
  const { data: groceries, error: e3 } = await owner.from("lists").insert({ household_id: hh!, name: "[DEV] Groceries", kind: "grocery" }).select("id").single();
  if (e3) throw e3;
  await owner.from("list_items").insert([
    { list_id: groceries.id, household_id: hh!, title: "[DEV] Milk", quantity: "2 L", category: "Dairy" },
    { list_id: groceries.id, household_id: hh!, title: "[DEV] Apples", quantity: "6", category: "Produce" },
    { list_id: groceries.id, household_id: hh!, title: "[DEV] Bread", category: "Bakery" },
  ], { defaultToNull: false });
  const today = new Date(Date.now() - 7 * 86400_000).toISOString().slice(0, 10); // start a week back so chores are due today in any time zone
  const { error: e4 } = await owner.from("chores").insert([
    { household_id: hh!, title: "[DEV] Feed Biscuit", emoji: "🐶", points: 2, assignee_member_id: id("Maya"), frequency: "daily", start_date: today },
    { household_id: hh!, title: "[DEV] Empty the dishwasher", emoji: "🍽️", points: 3, assignee_member_id: id("Leo"), frequency: "weekly", weekdays: [1, 3, 5], start_date: today },
    { household_id: hh!, title: "[DEV] Take out the bins", emoji: "🗑️", points: 2, frequency: "weekly", weekdays: [2], start_date: today, requires_approval: false },
  ], { defaultToNull: false });
  if (e4) throw e4;
  await owner.from("rewards").insert([{ household_id: hh!, title: "[DEV] Pick the movie", emoji: "🎬", cost: 10 }, { household_id: hh!, title: "[DEV] 30 min extra screen time", emoji: "🎮", cost: 15 }]);
  const { data: tacos, error: e5 } = await owner.from("recipes").insert({ household_id: hh!, title: "[DEV] Taco night", servings: 4 }).select("id").single();
  if (e5) throw e5;
  await owner.from("recipe_ingredients").insert([
    { recipe_id: tacos.id, household_id: hh!, name: "Tortillas", quantity: "8", category: "Bakery", position: 0 },
    { recipe_id: tacos.id, household_id: hh!, name: "Ground beef", quantity: "500 g", category: "Meat", position: 1 },
    { recipe_id: tacos.id, household_id: hh!, name: "Peanut salsa", quantity: "1 jar", category: "Pantry", position: 2 },
  ], { defaultToNull: false });
  const inDays = (n: number) => new Date(Date.now() + n * 86400_000).toISOString().slice(0, 10);
  await owner.from("meal_plan_entries").insert([
    { household_id: hh!, date: inDays(0), slot: "dinner", recipe_id: tacos.id },
    { household_id: hh!, date: inDays(1), slot: "dinner", title: "[DEV] Leftovers" },
  ], { defaultToNull: false });
  const { data: morning, error: e6 } = await owner.from("routines").insert({ household_id: hh!, member_id: id("Leo"), title: "[DEV] Morning", emoji: "☀️", bonus_points: 2 }).select("id").single();
  if (e6) throw e6;
  await owner.from("routine_steps").insert(([["Brush teeth", "🪥"], ["Get dressed", "👕"], ["Eat breakfast", "🥣"], ["Pack backpack", "🎒"]] as const)
    .map(([title, emoji], position) => ({ routine_id: morning.id, household_id: hh!, title, emoji, position })));
  await owner.from("maintenance_tasks").insert([
    { household_id: hh!, title: "[DEV] Replace furnace filter", area: "Basement", interval_days: 90, next_due: inDays(2), notes: "16x25x1 MERV 11" },
    { household_id: hh!, title: "[DEV] Test smoke alarms", area: "Whole house", interval_days: 180, next_due: inDays(-1) },
  ], { defaultToNull: false });
  console.log("Dev fixture household created (local only):");
  console.log(`  email:    ${email}`);
  console.log(`  password: ${password}`);
}
main().catch((e) => { console.error(e); process.exit(1); });
