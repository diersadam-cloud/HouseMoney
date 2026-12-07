import { requirePermission } from "@/lib/session";
import { createUserClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/shell/page-header";
import { LayoutManager } from "@/components/settings/layout-manager";

export const metadata = { title: "Dashboards" };

export default async function DashboardsSettingsPage() {
  const ctx = await requirePermission("dashboard", "manage");
  const supabase = await createUserClient();
  const [{ data: layouts }, { data: widgets }, { data: devices }] = await Promise.all([
    supabase.from("dashboard_layouts").select("id,name,orientation,is_default").eq("household_id", ctx.household.id).order("created_at"),
    supabase.from("dashboard_widgets").select("layout_id").eq("household_id", ctx.household.id),
    supabase.from("devices").select("name,layout_id").eq("household_id", ctx.household.id).is("revoked_at", null),
  ]);
  const rows = (layouts ?? []).map((l) => ({
    ...l,
    widgetCount: (widgets ?? []).filter((w) => w.layout_id === l.id).length,
    devices: (devices ?? []).filter((d) => d.layout_id === l.id).map((d) => d.name),
  }));
  return (
    <>
      <PageHeader title="Dashboards" subtitle="Layouts for the home screen and each wall display. The default layout is used anywhere a display has none assigned." />
      <LayoutManager layouts={rows} />
    </>
  );
}
