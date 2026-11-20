import Link from "next/link";
import { requireStaffPage } from "@/modules/staff/session";
import { AdminTitle } from "@/components/admin/shell";
import { Alert } from "@/components/ui/alert";
import { isoDateFromNow } from "@/lib/utils";

export const metadata = { title: "Dashboard" };

export default async function Dashboard({ searchParams }: { searchParams: Promise<{ denied?: string }> }) {
  const ctx = await requireStaffPage("content.view");
  const { denied } = await searchParams;
  const db = ctx.supabase;
  const soon = isoDateFromNow(30);
  const count = async (q: PromiseLike<{ count: number | null }>) => (await q).count ?? 0;
  const [drafts, submitted, reviewed, published, due, assumptionsPending] = await Promise.all([
    count(db.from("content_items").select("id", { count: "exact", head: true }).eq("status", "draft")),
    count(db.from("content_items").select("id", { count: "exact", head: true }).eq("status", "submitted")),
    count(db.from("content_items").select("id", { count: "exact", head: true }).eq("status", "reviewed")),
    count(db.from("content_items").select("id", { count: "exact", head: true }).eq("status", "published")),
    count(db.from("content_items").select("id", { count: "exact", head: true }).eq("status", "published").lte("next_review_due", soon)),
    count(db.from("calculator_assumption_versions").select("id", { count: "exact", head: true }).eq("status", "pending_review")),
  ]);
  const inquiries = ctx.permissions.has("inquiries.view") ? await count(db.from("advertiser_inquiries").select("id", { count: "exact", head: true }).eq("status", "new")) : null;
  const failedEmail = ctx.permissions.has("outbox.view") ? await count(db.from("email_outbox").select("id", { count: "exact", head: true }).eq("status", "failed")) : null;

  const cards: [string, number | null, string][] = [
    ["Drafts", drafts, "/admin/content?status=draft"],
    ["Awaiting review", submitted, "/admin/review"],
    ["Approved, ready to publish", reviewed, "/admin/content?status=reviewed"],
    ["Published", published, "/admin/content?status=published"],
    ["Review due within 30 days", due, "/admin/review"],
    ["Calculator defaults pending review", assumptionsPending, "/admin/assumptions"],
    ["New advertiser inquiries", inquiries, "/admin/inquiries"],
    ["Failed emails", failedEmail, "/admin/outbox?status=failed"],
  ];
  return (
    <>
      <AdminTitle title={`Hello, ${ctx.staff.display_name.split(" ")[0]}`} intro="What needs attention today." />
      {denied && <Alert tone="warning" className="mb-6">Your role doesn&apos;t include access to that area ({denied}).</Alert>}
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {cards.filter(([, n]) => n !== null).map(([label, n, href]) => (
          <li key={label}>
            <Link href={href} className="block rounded-xl border border-line bg-white p-4 hover:border-teal">
              <p className="num font-display text-3xl font-semibold text-navy">{n}</p>
              <p className="mt-1 text-sm text-muted">{label}</p>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
