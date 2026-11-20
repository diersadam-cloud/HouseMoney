import Link from "next/link";
import { requireStaffPage } from "@/modules/staff/session";
import { AdminTitle, Empty, StatusBadge, Table, td, th } from "@/components/admin/shell";
import { formatDate } from "@/lib/utils";

export const metadata = { title: "Review queue" };

export default async function ReviewQueue() {
  const ctx = await requireStaffPage("content.view");
  const soon = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10);
  const sel = "id, kind, slug, status, next_review_due, updated_at, current:content_revisions!content_items_current_revision_fk(title, revision_number, created_by)";
  const [{ data: submitted }, { data: due }] = await Promise.all([
    ctx.supabase.from("content_items").select(sel).eq("status", "submitted").order("updated_at"),
    ctx.supabase.from("content_items").select(sel).eq("status", "published").lte("next_review_due", soon).order("next_review_due"),
  ]);
  const row = (i: NonNullable<typeof submitted>[number], dateLabel: string) => {
    const cur = Array.isArray(i.current) ? i.current[0] : i.current;
    return (
      <tr key={i.id}>
        <td className={td}><Link href={`/admin/content/${i.id}`} className="font-semibold text-teal-dark underline">{cur?.title}</Link></td>
        <td className={td}>{i.kind}</td>
        <td className={td}><StatusBadge status={i.status} /></td>
        <td className={td}>{dateLabel}</td>
        <td className={td}>{cur?.created_by === ctx.userId ? "You wrote this — needs another reviewer" : ""}</td>
      </tr>
    );
  };
  return (
    <>
      <AdminTitle title="Review queue" intro="Submitted revisions waiting for a qualified reviewer, and published pages due for re-review within 30 days." />
      <h2 className="mb-3 text-xl font-semibold">Awaiting review</h2>
      {submitted?.length ? (
        <Table caption="Submitted content"><thead><tr><th className={th}>Title</th><th className={th}>Type</th><th className={th}>Status</th><th className={th}>Submitted</th><th className={th}>Note</th></tr></thead>
          <tbody>{submitted.map((i) => row(i, formatDate(i.updated_at)))}</tbody></Table>
      ) : <Empty>Nothing waiting for review.</Empty>}
      <h2 className="mb-3 mt-10 text-xl font-semibold">Review due</h2>
      {due?.length ? (
        <Table caption="Published content due for review"><thead><tr><th className={th}>Title</th><th className={th}>Type</th><th className={th}>Status</th><th className={th}>Review due</th><th className={th}></th></tr></thead>
          <tbody>{due.map((i) => row(i, formatDate(i.next_review_due)))}</tbody></Table>
      ) : <Empty>No published pages are due for review in the next 30 days.</Empty>}
      <p className="mt-6 text-sm text-muted">To re-review a published page, save a new revision (even with no text changes, add a change note), submit it, and have it approved. Reviewed dates are never reset automatically.</p>
    </>
  );
}
