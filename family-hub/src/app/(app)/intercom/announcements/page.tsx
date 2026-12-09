import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { requirePermission } from "@/lib/session";
import { createUserClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/shell/page-header";
import { Card } from "@/components/ui/card";
import { loadIntercom } from "@/lib/intercom/directory";
import { RulesList, SentList, SpokenComposer, type RuleRow, type Sent } from "@/components/intercom/announcements";

export const metadata = { title: "Spoken announcements" };

export default async function SpokenAnnouncementsPage() {
  const ctx = await requirePermission("intercom", "view");
  const supabase = await createUserClient();
  const { rooms } = await loadIntercom(ctx);
  const tablets = rooms.map((r) => ({ id: r.id, name: r.name, room: r.room, online: r.online }));
  const [{ data: sent }, { data: rules }] = await Promise.all([
    supabase.from("announcements").select("id,text,priority,status,source,scheduled_for,target_all,target_rooms,target_device_ids,created_by_member, announcement_deliveries(device_id,status,detail)")
      .eq("household_id", ctx.household.id).order("scheduled_for", { ascending: false }).limit(40),
    ctx.can("intercom", "manage") ? supabase.from("announcement_rules").select("*").eq("household_id", ctx.household.id).order("created_at") : Promise.resolve({ data: [] }),
  ]);
  const canManage = ctx.can("intercom", "manage");
  const items: Sent[] = (sent ?? []).map(({ announcement_deliveries, created_by_member, ...a }) => ({ ...a, deliveries: announcement_deliveries, cancellable: canManage || (!!ctx.member && created_by_member === ctx.member.id) }));
  return (
    <>
      <Link href="/intercom" className="mb-2 inline-flex items-center gap-1 text-sm font-semibold text-muted hover:text-ink"><ChevronLeft className="h-4 w-4" />Intercom</Link>
      <PageHeader title="Spoken announcements" subtitle="Speak a message on the household's tablets, now or later, and see where it played." />
      <div className="grid gap-6 xl:grid-cols-2">
        {ctx.can("intercom", "create") && <Card className="p-5 sm:p-6"><h2 className="mb-4 font-display text-xl">Announce</h2><SpokenComposer tablets={tablets} /></Card>}
        <Card className="p-5 sm:p-6"><h2 className="mb-2 font-display text-xl">Recent and scheduled</h2>
          <SentList items={items} tablets={tablets} />
        </Card>
      </div>
      {canManage && (
        <Card className="mt-6 p-5 sm:p-6">
          <h2 className="mb-2 font-display text-xl">Automatic announcements</h2>
          <RulesList rules={(rules ?? []) as RuleRow[]} tablets={tablets} />
        </Card>
      )}
    </>
  );
}
