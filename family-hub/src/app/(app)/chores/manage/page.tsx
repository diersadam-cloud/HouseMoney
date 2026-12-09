import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { requirePermission } from "@/lib/session";
import { loadChoreBoard } from "@/lib/chores/data";
import { PageHeader } from "@/components/shell/page-header";
import { Card } from "@/components/ui/card";
import { ManageChores } from "@/components/chores/manage";

export const metadata = { title: "Manage chores" };

export default async function ManageChoresPage() {
  const ctx = await requirePermission("chores", "create");
  const board = await loadChoreBoard(ctx);
  return (
    <>
      <Link href="/chores" className="mb-2 inline-flex items-center gap-1 text-sm font-semibold text-muted hover:text-ink"><ChevronLeft className="h-4 w-4" />Chores</Link>
      <PageHeader title="Manage chores & rewards" subtitle="Pausing a chore keeps its history and points; deleting removes both." />
      <Card className="p-5 sm:p-6"><ManageChores board={board} canDelete={ctx.can("chores", "delete")} canManage={ctx.can("chores", "manage")} /></Card>
    </>
  );
}
