import { requirePermission } from "@/lib/session";
import { createUserClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/shell/page-header";
import { IntegrationsManager } from "@/components/settings/integrations-manager";

export const metadata = { title: "Integrations & health" };

export default async function IntegrationsPage() {
  const ctx = await requirePermission("integrations", "view");
  const supabase = await createUserClient();
  const [{ data: integrations }, { data: health }, { data: calendars }] = await Promise.all([
    supabase.from("integrations").select("id,provider,display_name,account_label,status,last_success_at,last_error").eq("household_id", ctx.household.id).order("created_at"),
    supabase.from("integration_health").select("check_key,status,detail,corrective_action,checked_at,latency_ms").eq("household_id", ctx.household.id).order("checked_at", { ascending: false }).limit(200),
    supabase.from("calendars").select("id,name").eq("household_id", ctx.household.id).eq("read_only", false).order("name"),
  ]);
  const latest = new Map<string, NonNullable<typeof health>[number]>();
  for (const h of health ?? []) if (!latest.has(h.check_key)) latest.set(h.check_key, h);
  return (
    <>
      <PageHeader title="Integrations & health" subtitle="Everything here runs on your home network. Nothing is marked healthy until a real check succeeds." />
      <IntegrationsManager integrations={integrations ?? []} health={[...latest.values()]} calendars={calendars ?? []}
        canManage={ctx.can("integrations", "manage") && !ctx.isDevice} canImport={ctx.can("calendar", "create") && !!ctx.member && !ctx.isDevice} />
    </>
  );
}
