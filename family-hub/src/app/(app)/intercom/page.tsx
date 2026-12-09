import Link from "next/link";
import { Megaphone, PhoneCall, Volume2 } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { requirePermission } from "@/lib/session";
import { createUserClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/shell/page-header";
import { Card, EmptyState } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { IntercomPanel } from "@/components/intercom/intercom-panel";
import { loadIntercom } from "@/lib/intercom/directory";
import { fmtDay, fmtTime } from "@/lib/format";

export const metadata = { title: "Intercom" };
const ADULT = new Set(["owner", "admin", "adult"]);
const CALL_STATUS: Record<string, string> = { ringing: "Ringing", active: "In progress", ended: "Ended", declined: "Declined", missed: "Missed", failed: "Couldn't connect" };

export default async function IntercomPage() {
  const ctx = await requirePermission("intercom", "view");
  const supabase = await createUserClient();
  const { rooms, directory } = await loadIntercom(ctx);
  const [{ data: msgs }, { data: calls }] = await Promise.all([
    supabase.from("intercom_messages").select("id,body,priority,target_all,target_device_ids,target_member_ids,sender_member_id,sender_device_id,created_at, intercom_replies(id,reply,member_id,device_id,created_at)")
      .eq("household_id", ctx.household.id).order("created_at", { ascending: false }).limit(30),
    supabase.from("intercom_calls").select("id,mode,status,caller_member_id,caller_device_id,callee_device_id,created_at")
      .eq("household_id", ctx.household.id).order("created_at", { ascending: false }).limit(20),
  ]);
  const tz = ctx.household.timezone;
  const who = (memberId: string | null, deviceId: string | null) =>
    (memberId && directory.members[memberId]) || (deviceId && directory.devices[deviceId]) || "Someone";
  const when = (iso: string) => `${fmtDay(iso, tz, { month: "short", day: "numeric" })} · ${fmtTime(iso, tz)}`;
  const people = ctx.members.filter((m) => m.kind === "person" && m.role !== "display" && m.id !== ctx.member?.id).map((m) => ({ id: m.id, name: m.display_name }));

  return (
    <>
      <PageHeader title="Intercom" subtitle="Call a room, or send an announcement to displays and phones around the house."
        actions={<Link href="/intercom/announcements" className={buttonVariants({ variant: "secondary" })}><Volume2 className="h-4 w-4" />Spoken announcements</Link>} />
      <Card className="p-5 sm:p-6">
        <IntercomPanel rooms={rooms.filter((r) => r.id !== ctx.deviceId)} people={people} canSend={ctx.can("intercom", "create")}
          canDropIn={Boolean(ctx.member && ADULT.has(ctx.role))} />
      </Card>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card className="p-2">
          <h2 className="px-4 pt-3 font-display text-xl">Recent announcements</h2>
          {!msgs?.length ? <EmptyState icon={<Megaphone className="h-8 w-8" />} title="No announcements yet">Messages you can see appear here for 30 days.</EmptyState> : (
            <ul className="divide-y divide-line" data-testid="intercom-history">
              {msgs.map((m) => (
                <li key={m.id} className="p-4">
                  <p className="text-sm text-muted">{who(m.sender_member_id, m.sender_device_id)} → {m.target_all ? "Everyone" : [...m.target_device_ids.map((d) => directory.devices[d] ?? "a room"), ...m.target_member_ids.map((x) => directory.members[x] ?? "someone")].join(", ")} · {when(m.created_at)}</p>
                  <p className="mt-1 font-semibold">{m.body} {m.priority === "urgent" && <Badge tone="danger">Urgent</Badge>}</p>
                  {m.intercom_replies.length > 0 && (
                    <ul className="mt-2 space-y-1">
                      {m.intercom_replies.map((r) => <li key={r.id} className="text-sm"><span className="font-semibold">{who(r.member_id, r.device_id)}:</span> {r.reply}</li>)}
                    </ul>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card className="p-2">
          <h2 className="px-4 pt-3 font-display text-xl">Recent calls</h2>
          {!calls?.length ? <EmptyState icon={<PhoneCall className="h-8 w-8" />} title="No calls yet">Calls you took part in appear here.</EmptyState> : (
            <ul className="divide-y divide-line">
              {calls.map((c) => (
                <li key={c.id} className="flex items-center gap-3 p-4">
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">{who(c.caller_member_id, c.caller_device_id)} → {directory.devices[c.callee_device_id] ?? "a room"}{c.mode === "dropin" && " (drop in)"}</p>
                    <p className="text-sm text-muted">{when(c.created_at)}</p>
                  </div>
                  <Badge tone={c.status === "missed" || c.status === "failed" ? "warning" : "neutral"}>{CALL_STATUS[c.status] ?? c.status}</Badge>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
