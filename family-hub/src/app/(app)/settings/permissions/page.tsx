import { requirePermission } from "@/lib/session";
import { createUserClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/shell/page-header";
import { PermissionMatrix } from "@/components/settings/permission-matrix";

export const metadata = { title: "Permissions" };

export default async function PermissionsPage() {
  const ctx = await requirePermission("settings", "manage");
  const supabase = await createUserClient();
  const { data } = await supabase.from("role_permissions").select("role,module,action,allowed").eq("household_id", ctx.household.id);
  return (
    <>
      <PageHeader title="Permissions" subtitle="What each role can do. Owners and administrators always have full access. Changes are enforced by the database, not just hidden in the app." />
      <PermissionMatrix overrides={(data ?? []).map((o) => ({ ...o, role: o.role as string }))} />
    </>
  );
}
