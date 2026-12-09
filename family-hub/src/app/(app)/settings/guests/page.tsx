import { requirePermission } from "@/lib/session";
import { createUserClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/shell/page-header";
import { GuestPasses, HouseInfoForm } from "@/components/guests/guest-settings";

export const metadata = { title: "Guests & babysitters" };

export default async function GuestsPage() {
  const ctx = await requirePermission("home", "edit");
  const supabase = await createUserClient();
  const [{ data: info }, { data: passes }] = await Promise.all([
    supabase.from("house_info").select("*").eq("household_id", ctx.household.id).maybeSingle(),
    supabase.from("guest_passes").select("id,label,expires_at,revoked_at,last_used_at,use_count").eq("household_id", ctx.household.id).order("created_at", { ascending: false }).limit(20),
  ]);
  const kids = ctx.members.filter((m) => m.is_active && m.kind === "person" && (m.role === "child" || m.role === "teen")).map((m) => ({ id: m.id, name: m.display_name }));
  return (
    <>
      <PageHeader title="Guests & babysitters" subtitle="House info for a babysitter or visitor, shared with a link that expires." />
      <div className="space-y-6">
        <HouseInfoForm kids={kids} initial={{ contacts: (info?.emergency_contacts ?? []) as never, wifiName: info?.wifi_name ?? null, wifiPassword: info?.wifi_password ?? null, bedtimes: (info?.bedtimes ?? {}) as Record<string, string>, notes: info?.notes ?? null }} />
        <GuestPasses passes={passes ?? []} now={new Date().toISOString()} />
      </div>
    </>
  );
}
