import Link from "next/link";
import { requirePermission } from "@/lib/session";
import { createUserClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/shell/page-header";
import { CalendarSettings } from "@/components/settings/calendar-settings";
import { Button } from "@/components/ui/button";

export const metadata = { title: "Calendars" };

export default async function CalendarsSettingsPage() {
  const ctx = await requirePermission("calendar", "view");
  const supabase = await createUserClient();
  const { data: calendars } = await supabase.from("calendars")
    .select("id, name, color, kind, visibility, owner_member_id, source, read_only, show_on_dashboard, last_synced_at, integration_id")
    .eq("household_id", ctx.household.id).order("created_at");
  return (
    <>
      <PageHeader title="Calendars" subtitle="Who sees which calendar, and what shows on the dashboard."
        actions={ctx.can("integrations", "view") && <Button asChild variant="secondary"><Link href="/settings/integrations">Connect Google or an ICS feed</Link></Button>} />
      <CalendarSettings calendars={calendars ?? []} members={ctx.members.map((m) => ({ id: m.id, name: m.display_name }))}
        canCreate={ctx.can("calendar", "create")} canManage={ctx.can("calendar", "manage")} myMemberId={ctx.member?.id ?? null} />
    </>
  );
}
