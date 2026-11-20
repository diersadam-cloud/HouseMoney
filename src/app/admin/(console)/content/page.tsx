import Link from "next/link";
import { requireStaffPage } from "@/modules/staff/session";
import { AdminTitle, Empty, StatusBadge, Table, td, th } from "@/components/admin/shell";
import { Badge } from "@/components/ui/badge";
import { formatDate } from "@/lib/utils";

export const metadata = { title: "Content" };
const STATUSES = ["draft", "submitted", "reviewed", "published", "archived"] as const;

export default async function ContentList({ searchParams }: { searchParams: Promise<{ status?: string; kind?: string }> }) {
  const ctx = await requireStaffPage("content.view");
  const sp = await searchParams;
  let q = ctx.supabase.from("content_items").select("id, kind, slug, status, updated_at, next_review_due, is_demo, current:content_revisions!content_items_current_revision_fk(title, revision_number)").order("updated_at", { ascending: false }).limit(200);
  if (STATUSES.includes(sp.status as (typeof STATUSES)[number])) q = q.eq("status", sp.status as (typeof STATUSES)[number]);
  if (sp.kind === "article" || sp.kind === "video") q = q.eq("kind", sp.kind);
  const { data: items, error } = await q;
  const canEdit = ctx.permissions.has("content.edit");
  return (
    <>
      <AdminTitle
        title="Guides & videos"
        intro="Every save creates a new revision. Public pages change only when an approved revision is published."
        actions={canEdit && (
          <div className="flex gap-2">
            <Link href="/admin/content/new?kind=article" className="inline-flex h-10 items-center rounded-lg bg-teal px-4 text-sm font-semibold text-white">New guide</Link>
            <Link href="/admin/content/new?kind=video" className="inline-flex h-10 items-center rounded-lg border border-navy/25 bg-white px-4 text-sm font-semibold text-navy">New episode</Link>
          </div>
        )}
      />
      <nav aria-label="Filter" className="mb-4 flex flex-wrap gap-2 text-sm">
        {[["", "All"], ...STATUSES.map((s) => [s, s])].map(([s, label]) => (
          <Link key={s} href={s ? `/admin/content?status=${s}` : "/admin/content"} aria-current={(sp.status ?? "") === s ? "page" : undefined} className="rounded-full border border-line bg-white px-3 py-1 capitalize aria-[current=page]:bg-navy aria-[current=page]:text-paper">{label}</Link>
        ))}
      </nav>
      {error ? <Empty>Couldn&apos;t load content.</Empty> : !items?.length ? <Empty>Nothing here yet.</Empty> : (
        <Table caption="Content items">
          <thead><tr><th className={th}>Title</th><th className={th}>Type</th><th className={th}>Status</th><th className={th}>Revision</th><th className={th}>Next review</th><th className={th}>Updated</th></tr></thead>
          <tbody>
            {items.map((i) => {
              const cur = Array.isArray(i.current) ? i.current[0] : i.current;
              return (
                <tr key={i.id}>
                  <td className={td}><Link href={`/admin/content/${i.id}`} className="font-semibold text-teal-dark underline">{cur?.title ?? i.slug}</Link>{i.is_demo && <Badge tone="danger" className="ml-2">demo</Badge>}<div className="font-mono text-xs text-muted">{i.slug}</div></td>
                  <td className={td}>{i.kind}</td>
                  <td className={td}><StatusBadge status={i.status} /></td>
                  <td className={td}>#{cur?.revision_number}</td>
                  <td className={td}>{i.next_review_due ? formatDate(i.next_review_due) : "—"}</td>
                  <td className={td}>{formatDate(i.updated_at)}</td>
                </tr>
              );
            })}
          </tbody>
        </Table>
      )}
    </>
  );
}
