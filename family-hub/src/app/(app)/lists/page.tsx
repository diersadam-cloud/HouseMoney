import Link from "next/link";
import { ListChecks, ShoppingCart, Lock, Users } from "lucide-react";
import { requirePermission } from "@/lib/session";
import { createUserClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/shell/page-header";
import { Card, EmptyState } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ListDialogButton } from "@/components/lists/list-dialog-button";

export const metadata = { title: "Lists" };
const ADULT = new Set(["owner", "admin", "adult"]);

export default async function ListsPage({ searchParams }: { searchParams: Promise<{ archived?: string }> }) {
  const ctx = await requirePermission("lists", "view");
  const showArchived = (await searchParams).archived === "1";
  const supabase = await createUserClient();
  let q = supabase.from("lists").select("id,name,kind,visibility,archived_at, list_items(done_at)").eq("household_id", ctx.household.id).order("position").order("created_at");
  q = showArchived ? q.not("archived_at", "is", null) : q.is("archived_at", null);
  const { data } = await q;
  const lists = data ?? [];
  return (
    <>
      <PageHeader title="Lists" subtitle="Shared to-do and grocery lists. Tick things off from any phone or display."
        actions={ctx.can("lists", "create") && ctx.member ? <ListDialogButton canAdults={ADULT.has(ctx.role)} /> : undefined} />
      {lists.length === 0 ? (
        <Card><EmptyState icon={<ListChecks className="h-8 w-8" />} title={showArchived ? "No archived lists" : "No lists yet"}>
          {showArchived ? "Archived lists appear here." : ctx.can("lists", "create") ? "Create a grocery list or a to-do list to get started." : "Lists your family shares with you will appear here."}
        </EmptyState></Card>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {lists.map((l) => {
            const open = l.list_items.filter((i) => !i.done_at).length;
            const Icon = l.kind === "grocery" ? ShoppingCart : ListChecks;
            return (
              <li key={l.id}>
                <Link href={`/lists/${l.id}`} className="flex items-center gap-4 rounded-3xl bg-card p-5 shadow-card transition hover:-translate-y-0.5">
                  <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-accent-soft"><Icon className="h-6 w-6" /></span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-display text-xl">{l.name}</p>
                    <p className="text-sm text-muted">{open === 0 ? "Nothing to do" : `${open} to go`}</p>
                  </div>
                  {l.visibility === "private" ? <Badge><Lock className="mr-1 h-3 w-3" />Only me</Badge> : l.visibility === "adults" ? <Badge tone="info"><Users className="mr-1 h-3 w-3" />Adults</Badge> : null}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      <p className="mt-6 text-sm"><Link className="text-accent underline underline-offset-4" href={showArchived ? "/lists" : "/lists?archived=1"}>{showArchived ? "Back to current lists" : "Show archived lists"}</Link></p>
    </>
  );
}
