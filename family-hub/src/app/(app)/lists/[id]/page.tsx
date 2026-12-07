import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { requirePermission } from "@/lib/session";
import { createUserClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/shell/page-header";
import { Card } from "@/components/ui/card";
import { Alert } from "@/components/ui/badge";
import { ListItems } from "@/components/lists/list-items";
import { ListDialogButton } from "@/components/lists/list-dialog-button";

const ADULT = new Set(["owner", "admin", "adult"]);

export default async function ListPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requirePermission("lists", "view");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const supabase = await createUserClient();
  const [{ data: list }, { data: items }] = await Promise.all([
    supabase.from("lists").select("id,name,kind,visibility,color,archived_at,owner_member_id").eq("id", id).maybeSingle(),
    supabase.from("list_items").select("id,title,quantity,category,notes,assignee_member_id,due_date,done_at,done_by_member").eq("list_id", id).order("position").order("created_at"),
  ]);
  if (!list) notFound();
  const people = Object.fromEntries(ctx.members.filter((m) => m.kind === "person" && m.is_active && m.role !== "display").map((m) => [m.id, m.display_name]));
  const canManage = Boolean(ctx.member && (list.owner_member_id === ctx.member.id || ctx.can("lists", "delete")));
  return (
    <>
      <Link href="/lists" className="mb-2 inline-flex items-center gap-1 text-sm font-semibold text-muted hover:text-ink"><ChevronLeft className="h-4 w-4" />All lists</Link>
      <PageHeader title={list.name} subtitle={list.kind === "grocery" ? "Grocery list" : "To-do list"}
        actions={canManage ? <ListDialogButton list={list} canAdults={ADULT.has(ctx.role)} /> : undefined} />
      {list.archived_at && <Alert tone="info" className="mb-4">This list is archived. Restore it from List settings to show it on dashboards again.</Alert>}
      <Card className="p-5 sm:p-6">
        <ListItems listId={list.id} kind={list.kind} items={items ?? []} people={people} canEdit={ctx.can("lists", "edit")} />
      </Card>
    </>
  );
}
