import Link from "next/link";
import { requireStaffPage } from "@/modules/staff/session";
import { AdminTitle, Empty, StatusBadge, Table, td, th } from "@/components/admin/shell";
import { ActionForm } from "@/components/admin/action-form";
import { Alert } from "@/components/ui/alert";
import { requeueEmail } from "@/modules/staff/ops-actions";
import { emailAvailable } from "@/lib/email/provider";
import { env } from "@/lib/env";

export const metadata = { title: "Email outbox" };
const STATUSES = ["pending", "processing", "sent", "failed", "cancelled"] as const;

export default async function OutboxPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const ctx = await requireStaffPage("outbox.view");
  const { status } = await searchParams;
  let q = ctx.supabase.from("email_outbox").select("id, kind, to_email, status, attempts, max_attempts, next_attempt_at, last_error, provider, sent_at, cancelled_reason, created_at").order("created_at", { ascending: false }).limit(200);
  if (STATUSES.includes(status as (typeof STATUSES)[number])) q = q.eq("status", status!);
  const { data } = await q;
  const e = env();
  return (
    <>
      <AdminTitle title="Email outbox" intro="Durable queue for confirmation and operational emails. “Sent” means the provider accepted the message — not that it reached an inbox." />
      {!emailAvailable() ? (
        <Alert tone="warning" title="Email delivery is not configured" className="mb-6">Provider: {e.EMAIL_PROVIDER}. Jobs stay pending (attempts aren&apos;t consumed) until a provider and verified sender are configured.</Alert>
      ) : e.EMAIL_PROVIDER === "sink" ? (
        <Alert tone="info" className="mb-6">Development mail sink: messages are written to <code>{e.MAIL_SINK_DIR}</code> and never delivered.</Alert>
      ) : null}
      <nav aria-label="Filter" className="mb-4 flex flex-wrap gap-2 text-sm">
        {["", ...STATUSES].map((s) => <Link key={s} href={s ? `/admin/outbox?status=${s}` : "/admin/outbox"} className="rounded-full border border-line bg-white px-3 py-1">{s || "all"}</Link>)}
      </nav>
      {!data?.length ? <Empty>No email jobs.</Empty> : (
        <Table caption="Email jobs">
          <thead><tr><th className={th}>Created</th><th className={th}>Kind</th><th className={th}>To</th><th className={th}>Status</th><th className={th}>Attempts</th><th className={th}>Detail</th><th className={th}></th></tr></thead>
          <tbody>{data.map((j) => (
            <tr key={j.id}>
              <td className={td}>{new Date(j.created_at).toLocaleString("en-US")}</td><td className={td}>{j.kind.replace(/_/g, " ")}</td><td className={td}>{j.to_email}</td>
              <td className={td}><StatusBadge status={j.status} /></td><td className={td}>{j.attempts}/{j.max_attempts}</td>
              <td className={`${td} text-xs text-muted`}>{j.status === "sent" ? `${j.provider} · ${new Date(j.sent_at!).toLocaleString("en-US")}` : j.cancelled_reason ?? j.last_error ?? (j.status === "pending" ? `next try ${new Date(j.next_attempt_at).toLocaleTimeString("en-US")}` : "")}</td>
              <td className={td}>{j.status === "failed" && <ActionForm action={requeueEmail} submitLabel="Retry" variant="secondary" className="space-y-1"><input type="hidden" name="id" value={j.id} /></ActionForm>}</td>
            </tr>
          ))}</tbody>
        </Table>
      )}
    </>
  );
}
