import { requirePermission } from "@/lib/session";
import { createUserClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/shell/page-header";
import { FamilyManager } from "@/components/family/family-manager";

export const metadata = { title: "Family" };

export default async function FamilyPage() {
  const ctx = await requirePermission("members", "view");
  const supabase = await createUserClient();
  const canManage = ctx.can("members", "manage") && !(ctx.isDevice && !ctx.member);
  const [{ data: withPin }, { data: invites }] = await Promise.all([
    supabase.rpc("members_with_pin", { p_household_id: ctx.household.id }),
    canManage ? supabase.from("household_invitations").select("id,role,email,member_id,expires_at,accepted_at,revoked_at").eq("household_id", ctx.household.id).order("created_at", { ascending: false }).limit(50) : Promise.resolve({ data: [] }),
  ]);
  return (
    <>
      <PageHeader title="Family" subtitle={`${ctx.members.filter((m) => m.kind === "person").length} people in ${ctx.household.name}`} />
      <FamilyManager
        members={ctx.members}
        myId={ctx.member?.id ?? null}
        myRole={ctx.role}
        canCreate={ctx.can("members", "create")}
        canEdit={ctx.can("members", "edit")}
        canDelete={ctx.can("members", "delete")}
        canManage={canManage}
        withPin={(withPin ?? []) as string[]}
        invites={invites ?? []}
      />
    </>
  );
}
