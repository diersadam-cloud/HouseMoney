import Link from "next/link";
import { requirePermission } from "@/lib/session";
import { createUserClient } from "@/lib/supabase/server";
import { isAdultRole } from "@/lib/permissions/defaults";
import { PageHeader } from "@/components/shell/page-header";
import { buttonVariants } from "@/components/ui/button";
import { DocumentsBoard } from "@/components/house/documents";

export const metadata = { title: "Documents & warranties" };
const todayIn = (tz: string) => new Intl.DateTimeFormat("sv-SE", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

export default async function DocumentsPage() {
  const ctx = await requirePermission("home", "view");
  const supabase = await createUserClient();
  const { data } = await supabase.from("documents")
    .select("id,title,category,visibility,item_name,purchased_on,expires_on,remind_days_before,notes,file_name,mime_type,size_bytes,created_at")
    .eq("household_id", ctx.household.id).order("created_at", { ascending: false });
  return (
    <>
      <PageHeader title="Documents & warranties" subtitle="Manuals, receipts, warranties and important papers, with reminders before they run out."
        actions={<Link href="/house" className={buttonVariants({ variant: "secondary" })}>House jobs</Link>} />
      <DocumentsBoard docs={data ?? []} today={todayIn(ctx.household.timezone)} isAdult={isAdultRole(ctx.role)}
        canCreate={ctx.can("home", "create")} canEdit={ctx.can("home", "edit")} canDelete={ctx.can("home", "delete")} />
    </>
  );
}
