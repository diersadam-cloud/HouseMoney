import { requirePermission } from "@/lib/session";
import { createUserClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/shell/page-header";
import { DeviceManager } from "@/components/settings/device-manager";
import { parseDeviceSettings } from "@/lib/settings";
import { env } from "@/lib/env";

export const metadata = { title: "Device management" };

export default async function DevicesPage() {
  const ctx = await requirePermission("devices", "manage");
  const supabase = await createUserClient();
  const [{ data: devices }, { data: remotes }, { data: layouts }, { data: hp }, { data: commands }] = await Promise.all([
    supabase.from("devices").select("id,name,device_type,layout_id,settings,allow_profile_switching,max_profile_role,intercom_enabled,allow_dropin,last_seen_at,app_version,user_agent,refresh_requested_at,revoked_at,created_at,room,platform,os_name,os_version,model,battery_level,charging,volume_level,muted,brightness,audio_output,audio_devices,capabilities,reported_at,last_sync_at,policy,clock_skew_ms,ip_address,browser,screen_on").eq("household_id", ctx.household.id).order("created_at"),
    supabase.from("device_remote_admin").select("device_id,base_url,auth_kind,last_status,last_info,last_checked_at,last_error").eq("household_id", ctx.household.id),
    supabase.from("dashboard_layouts").select("id,name,is_default").eq("household_id", ctx.household.id).order("created_at"),
    supabase.from("device_policies").select("policy").eq("household_id", ctx.household.id).maybeSingle(),
    supabase.from("device_commands").select("id,device_id,kind,payload,status,result,created_at").eq("household_id", ctx.household.id).order("created_at", { ascending: false }).limit(100),
  ]);
  return (
    <>
      <PageHeader title="Device management" subtitle="Pair, monitor and control wall tablets and other displays. Each one signs in with its own revocable credentials; no family password is stored on it." />
      <DeviceManager
        devices={(devices ?? []).map((d) => ({ ...d, remote: ((remotes ?? []).find((r) => r.device_id === d.id) ?? null) as never, settings: parseDeviceSettings(d.settings), audio_devices: (d.audio_devices ?? []) as never, capabilities: (d.capabilities ?? {}) as never, policy: (d.policy ?? {}) as never }))}
        householdPolicy={(hp?.policy ?? {}) as never}
        commands={(commands ?? []) as never}
        layouts={layouts ?? []}
        canManage={ctx.can("devices", "manage")}
        pairUrl={`${env().NEXT_PUBLIC_APP_URL}/pair`}
        now={new Date().toISOString()}
      />
    </>
  );
}
