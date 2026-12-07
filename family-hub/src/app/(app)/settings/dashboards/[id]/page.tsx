import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { requirePermission } from "@/lib/session";
import { loadDashboard } from "@/lib/dashboard/data";
import { DashboardGrid } from "@/components/dashboard/grid";
import { Widget } from "@/components/dashboard/widgets";
import { PageHeader } from "@/components/shell/page-header";
import { Button } from "@/components/ui/button";

export const metadata = { title: "Edit dashboard" };

export default async function EditLayoutPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const ctx = await requirePermission("dashboard", "manage");
  const d = await loadDashboard(ctx, id);
  if (!d.layout) notFound();
  const rendered = Object.fromEntries(d.widgets.map((w) => [w.id, <Widget key={w.id} w={w} d={d} />]));
  return (
    <>
      <PageHeader title={d.layout.name} subtitle="Choose “Edit layout” to add, remove, resize or reorder widgets."
        actions={<Button asChild variant="ghost"><Link href="/settings/dashboards"><ArrowLeft className="h-4 w-4" />All layouts</Link></Button>} />
      <DashboardGrid layoutId={d.layout.id} widgets={d.widgets} rendered={rendered} canEdit />
    </>
  );
}
