import { requireStaffPage } from "@/modules/staff/session";
import { AdminTitle, Empty, StatusBadge, Table, td, th } from "@/components/admin/shell";
import { ActionForm } from "@/components/admin/action-form";
import { Field, Input, Select } from "@/components/ui/field";
import { addSuppression } from "@/modules/staff/ops-actions";
import { formatDate } from "@/lib/utils";

export const metadata = { title: "Subscribers" };

export default async function SubscribersPage() {
  const ctx = await requireStaffPage("subscribers.view");
  const db = ctx.supabase;
  const counts = await Promise.all((["pending", "active", "unsubscribed"] as const).map(async (s) => [s, (await db.from("newsletter_subscribers").select("id", { count: "exact", head: true }).eq("status", s)).count ?? 0] as const));
  const { count: suppressed } = await db.from("suppression_records").select("email_hash", { count: "exact", head: true });
  const { data: recent } = await db.from("newsletter_subscribers").select("email, status, consent_version, source, requested_at, confirmed_at, unsubscribed_at").order("updated_at", { ascending: false }).limit(100);
  return (
    <>
      <AdminTitle title="Subscribers" intro="Double opt-in newsletter list. Broadcast sending is not part of V1." actions={<a href="/admin/export/subscribers" className="inline-flex h-10 items-center rounded-lg bg-navy px-4 text-sm font-semibold text-paper">Export CSV (audited)</a>} />
      <ul className="mb-8 grid gap-4 sm:grid-cols-4">
        {[...counts, ["suppressed", suppressed ?? 0] as const].map(([k, n]) => (
          <li key={k} className="rounded-xl border border-line bg-white p-4"><p className="num font-display text-3xl font-semibold">{n}</p><p className="text-sm capitalize text-muted">{k}</p></li>
        ))}
      </ul>
      {recent?.length ? (
        <Table caption="Recent subscriber records">
          <thead><tr><th className={th}>Email</th><th className={th}>Status</th><th className={th}>Consent version</th><th className={th}>Source</th><th className={th}>Requested</th><th className={th}>Confirmed</th><th className={th}>Unsubscribed</th></tr></thead>
          <tbody>{recent.map((s) => (
            <tr key={s.email}><td className={td}>{s.email}</td><td className={td}><StatusBadge status={s.status} /></td><td className={`${td} font-mono text-xs`}>{s.consent_version}</td><td className={td}>{s.source}</td><td className={td}>{formatDate(s.requested_at)}</td><td className={td}>{formatDate(s.confirmed_at) || "—"}</td><td className={td}>{formatDate(s.unsubscribed_at) || "—"}</td></tr>
          ))}</tbody>
        </Table>
      ) : <Empty>No subscribers yet.</Empty>}
      <section className="mt-10 max-w-xl rounded-xl border border-line bg-white p-5">
        <h2 className="text-xl font-semibold">Suppress an address</h2>
        <p className="mt-1 text-sm text-muted">For bounces, complaints, or requests received outside the site. Suppressed addresses are never emailed again and can&apos;t be re-subscribed automatically.</p>
        <ActionForm action={addSuppression} submitLabel="Suppress" variant="danger" className="mt-4 space-y-4">
          <Field id="sup-email" label="Email">{(a) => <Input {...a} name="email" type="email" required />}</Field>
          <Field id="sup-reason" label="Reason">{(a) => <Select {...a} name="reason"><option value="manual">Request / manual</option><option value="complaint">Complaint</option><option value="bounce">Hard bounce</option></Select>}</Field>
          <Field id="sup-note" label="Note" optional>{(a) => <Input {...a} name="note" maxLength={300} />}</Field>
        </ActionForm>
      </section>
    </>
  );
}
