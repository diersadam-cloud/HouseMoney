import { requireStaffPage } from "@/modules/staff/session";
import { AdminTitle, Empty, Table, td, th } from "@/components/admin/shell";

export const metadata = { title: "Audit history" };

export default async function AuditPage({ searchParams }: { searchParams: Promise<{ before?: string }> }) {
  const ctx = await requireStaffPage("audit.view");
  const before = Number((await searchParams).before) || null;
  let q = ctx.supabase.from("audit_events").select("*").order("id", { ascending: false }).limit(100);
  if (before) q = q.lt("id", before);
  const [{ data }, { data: staff }] = await Promise.all([q, ctx.supabase.from("staff_members").select("user_id, display_name")]);
  const names = new Map(staff?.map((s) => [s.user_id, s.display_name]));
  return (
    <>
      <AdminTitle title="Audit history" intro="Append-only for application roles: updates and deletes are rejected by database triggers and grants. A database superuser or the hosting provider could still alter data, so this is not tamper-proof; export it regularly to separate storage." />
      {!data?.length ? <Empty>No events.</Empty> : (
        <Table caption="Audit events">
          <thead><tr><th className={th}>When</th><th className={th}>Actor</th><th className={th}>Action</th><th className={th}>Target</th><th className={th}>Details</th></tr></thead>
          <tbody>{data.map((e) => (
            <tr key={e.id}>
              <td className={td}>{new Date(e.occurred_at).toLocaleString("en-US")}</td>
              <td className={td}>{e.actor_id ? names.get(e.actor_id) ?? e.actor_id.slice(0, 8) : "system"}</td>
              <td className={`${td} font-mono text-xs`}>{e.action}</td>
              <td className={`${td} text-xs`}>{e.target_type}{e.target_id && <span className="block font-mono text-muted">{e.target_id.slice(0, 13)}</span>}</td>
              <td className={`${td} font-mono text-xs text-muted`}>{Object.keys(e.details as object).length ? JSON.stringify(e.details) : ""}</td>
            </tr>
          ))}</tbody>
        </Table>
      )}
      {data && data.length === 100 && <a href={`/admin/audit?before=${data.at(-1)!.id}`} className="mt-4 inline-block text-teal-dark underline">Older events →</a>}
    </>
  );
}
