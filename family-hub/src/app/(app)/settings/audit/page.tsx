import { requirePermission } from "@/lib/session";
import { createUserClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/shell/page-header";
import { Card, EmptyState } from "@/components/ui/card";
import { ScrollText } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";

export const metadata = { title: "Audit log" };
const PAGE = 50;

export default async function AuditPage({ searchParams }: { searchParams: Promise<{ before?: string }> }) {
  const ctx = await requirePermission("audit", "view");
  const { before } = await searchParams;
  const supabase = await createUserClient();
  let q = supabase.from("audit_logs").select("id,action,entity_type,entity_id,actor_member_id,actor_device_id,details,created_at").eq("household_id", ctx.household.id).order("id", { ascending: false }).limit(PAGE);
  if (before && /^\d+$/.test(before)) q = q.lt("id", Number(before));
  const [{ data: rows }, { data: devices }] = await Promise.all([q, supabase.from("devices").select("id,name").eq("household_id", ctx.household.id)]);
  const who = (r: { actor_member_id: string | null; actor_device_id: string | null }) => {
    const m = ctx.members.find((x) => x.id === r.actor_member_id)?.display_name;
    const d = devices?.find((x) => x.id === r.actor_device_id)?.name;
    return [m, d && `on ${d}`].filter(Boolean).join(" ") || (r.actor_member_id ? "Former member" : "System");
  };
  return (
    <>
      <PageHeader title="Audit log" subtitle="Security-relevant changes: members, roles, permissions, devices, integrations and settings." />
      {!rows?.length ? <EmptyState icon={<ScrollText />} title="Nothing logged yet" /> : (
        <Card className="overflow-x-auto p-0">
          <table className="w-full min-w-[640px] text-sm">
            <thead><tr className="border-b border-line text-left text-muted"><th className="p-3">When</th><th className="p-3">Who</th><th className="p-3">What</th><th className="p-3">Details</th></tr></thead>
            <tbody>{rows.map((r) => (
              <tr key={r.id} className="border-b border-line last:border-0 align-top">
                <td className="whitespace-nowrap p-3 text-muted">{new Date(r.created_at).toLocaleString("en-US", { timeZone: ctx.household.timezone })}</td>
                <td className="p-3">{who(r)}</td>
                <td className="p-3"><span className="font-mono text-xs">{r.action}</span> <span className="text-muted">{r.entity_type}</span></td>
                <td className="max-w-sm break-words p-3 font-mono text-xs text-muted">{Object.keys(r.details ?? {}).length ? JSON.stringify(r.details) : ""}</td>
              </tr>))}
            </tbody>
          </table>
        </Card>
      )}
      {rows?.length === PAGE && <div className="mt-4 flex justify-end"><Button asChild variant="secondary"><Link href={`/settings/audit?before=${rows.at(-1)!.id}`}>Older</Link></Button></div>}
    </>
  );
}
