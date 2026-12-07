import { requirePermission } from "@/lib/session";
import { createUserClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/shell/page-header";
import { DeviceManager } from "@/components/settings/device-manager";
import { parseDeviceSettings } from "@/lib/settings";
import { env } from "@/lib/env";

export const metadata = { title: "Displays & devices" };

export default async function DevicesPage() {
  const ctx = await requirePermission("devices", "view");
  const supabase = await createUserClient();
  const [{ data: devices }, { data: layouts }] = await Promise.all([
    supabase.from("devices").select("id,name,device_type,layout_id,settings,allow_profile_switching,max_profile_role,intercom_enabled,allow_dropin,last_seen_at,app_version,user_agent,refresh_requested_at,revoked_at,created_at").eq("household_id", ctx.household.id).order("created_at"),
    supabase.from("dashboard_layouts").select("id,name,is_default").eq("household_id", ctx.household.id).order("created_at"),
  ]);
  return (
    <>
      <PageHeader title="Displays & devices" subtitle="Pair wall displays and tablets. Each display signs in with its own revocable credentials — no family password is stored on it." />
      <DeviceManager
        devices={(devices ?? []).map((d) => ({ ...d, settings: parseDeviceSettings(d.settings) }))}
        layouts={layouts ?? []}
        canManage={ctx.can("devices", "manage")}
        pairUrl={`${env().NEXT_PUBLIC_APP_URL}/pair`}
        now={new Date().toISOString()}
      />
    </>
  );
}
