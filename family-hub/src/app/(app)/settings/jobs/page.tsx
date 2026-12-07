import { requirePermission } from "@/lib/session";
import { createUserClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/shell/page-header";
import { Card, EmptyState } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { RequeueButton } from "@/components/settings/requeue-button";
import { ListChecks } from "lucide-react";

export const metadata = { title: "Background jobs" };
const TONE = { queued: "info", running: "accent", succeeded: "ok", failed: "warning", dead: "danger" } as const;

export default async function JobsPage() {
  const ctx = await requirePermission("settings", "manage");
  const supabase = await createUserClient();
  const { data: jobs } = await supabase.from("jobs").select("id,kind,status,attempts,max_attempts,run_at,last_error,finished_at,created_at").eq("household_id", ctx.household.id).order("created_at", { ascending: false }).limit(100);
  const counts = (jobs ?? []).reduce<Record<string, number>>((a, j) => ({ ...a, [j.status]: (a[j.status] ?? 0) + 1 }), {});
  return (
    <>
      <PageHeader title="Background jobs" subtitle="Syncs, reminders and other scheduled work run by the worker. Failed jobs retry with backoff; jobs that keep failing stop here for review." />
      <div className="mb-4 flex flex-wrap gap-2">{Object.entries(counts).map(([s, n]) => <Badge key={s} tone={TONE[s as keyof typeof TONE]}>{s}: {n}</Badge>)}</div>
      {!jobs?.length ? <EmptyState icon={<ListChecks />} title="No jobs yet">Jobs appear once the worker runs (see DEPLOYMENT.md).</EmptyState> : (
        <Card className="overflow-x-auto p-0">
          <table className="w-full min-w-[720px] text-sm">
            <thead><tr className="border-b border-line text-left text-muted"><th className="p-3">Job</th><th className="p-3">Status</th><th className="p-3">Attempts</th><th className="p-3">When</th><th className="p-3">Last error</th><th className="p-3" /></tr></thead>
            <tbody>{jobs.map((j) => (
              <tr key={j.id} className="border-b border-line last:border-0 align-top">
                <td className="p-3 font-mono text-xs">{j.kind}</td>
                <td className="p-3"><Badge tone={TONE[j.status as keyof typeof TONE]}>{j.status}</Badge></td>
                <td className="p-3">{j.attempts}/{j.max_attempts}</td>
                <td className="p-3 text-muted">{new Date(j.finished_at ?? j.run_at).toLocaleString()}</td>
                <td className="max-w-xs break-words p-3 text-xs text-danger">{j.last_error}</td>
                <td className="p-3">{j.status === "dead" && <RequeueButton id={j.id} />}</td>
              </tr>))}
            </tbody>
          </table>
        </Card>
      )}
    </>
  );
}
