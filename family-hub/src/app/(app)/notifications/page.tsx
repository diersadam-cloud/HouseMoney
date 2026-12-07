import { Bell } from "lucide-react";
import { requirePermission } from "@/lib/session";
import { createUserClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/shell/page-header";
import { Card, EmptyState } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { MarkReadButton } from "@/components/dashboard/mark-read";
import { fmtDay, fmtTime } from "@/lib/format";

export const metadata = { title: "Reminders" };

export default async function NotificationsPage() {
  const ctx = await requirePermission("notifications", "view");
  const supabase = await createUserClient();
  const { data } = await supabase.from("notifications").select("id,title,body,priority,category,created_at,read_at,member_id").eq("household_id", ctx.household.id).order("created_at", { ascending: false }).limit(100);
  const items = data ?? [];
  const tz = ctx.household.timezone;
  return (
    <>
      <PageHeader title="Reminders" subtitle="Event reminders and household notices. Delivered here and on displays; push, email and SMS channels are planned." />
      <Card className="p-2">
        {items.length === 0 ? <EmptyState icon={<Bell className="h-8 w-8" />} title="No reminders yet">Add a reminder to an event and it will appear here when it&apos;s due.</EmptyState> : (
          <ul className="divide-y divide-line">
            {items.map((n) => (
              <li key={n.id} className={`flex items-start gap-4 p-4 ${n.read_at ? "opacity-60" : ""}`}>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{n.title} {n.priority !== "normal" && n.priority !== "low" && <Badge tone="warning">{n.priority}</Badge>}</p>
                  {n.body && <p className="text-sm text-muted">{n.body}</p>}
                  <p className="mt-1 text-xs text-muted">{fmtDay(n.created_at, tz, { month: "short", day: "numeric" })} · {fmtTime(n.created_at, tz)}{n.member_id ? "" : " · Everyone"}</p>
                </div>
                {!n.read_at && ctx.can("notifications", "edit") && <MarkReadButton id={n.id} />}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
