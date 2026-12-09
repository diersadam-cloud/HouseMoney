import Link from "next/link";
import { requirePermission } from "@/lib/session";
import { buttonVariants } from "@/components/ui/button";
import { createUserClient } from "@/lib/supabase/server";
import { parseHouseholdSettings } from "@/lib/settings";
import { PageHeader } from "@/components/shell/page-header";
import { MaintenanceBoard } from "@/components/house/maintenance";

export const metadata = { title: "House care" };
const todayIn = (tz: string) => new Intl.DateTimeFormat("sv-SE", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

export default async function HousePage() {
  const ctx = await requirePermission("home", "view");
  const supabase = await createUserClient();
  const { data } = await supabase.from("maintenance_tasks")
    .select("id,title,notes,area,interval_days,next_due,remind_days_before,assignee_member_id,active, maintenance_logs(done_on,done_by_member,notes,cost_cents)")
    .eq("household_id", ctx.household.id).order("next_due");
  const tasks = (data ?? []).map((t) => ({ ...t, logs: [...t.maintenance_logs].sort((a, b) => b.done_on.localeCompare(a.done_on)).map((l) => ({ done_on: l.done_on, done_by: l.done_by_member, notes: l.notes, cost_cents: l.cost_cents })) }));
  const people = ctx.members.filter((m) => m.kind === "person" && m.is_active && m.role !== "display").map((m) => ({ id: m.id, name: m.display_name }));
  return (
    <>
      <PageHeader title="House care" subtitle="Recurring jobs around the house, with reminders before they're due."
        actions={<Link href="/house/documents" className={buttonVariants({ variant: "secondary" })}>Documents &amp; warranties</Link>} />
      <MaintenanceBoard tasks={tasks} today={todayIn(ctx.household.timezone)} people={people} currency={parseHouseholdSettings(ctx.household.settings).currency}
        canCreate={ctx.can("home", "create")} canEdit={ctx.can("home", "edit")} canDelete={ctx.can("home", "delete")} />
    </>
  );
}
