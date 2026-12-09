import Link from "next/link";
import { requirePermission } from "@/lib/session";
import { createUserClient } from "@/lib/supabase/server";
import { assistantConfigured } from "@/lib/env";
import { visibleTranscript } from "@/lib/assistant/service";
import { PageHeader } from "@/components/shell/page-header";
import { Alert } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import { AssistantChat } from "@/components/assistant/chat";

export const metadata = { title: "Assistant" };
export const dynamic = "force-dynamic";

export default async function AssistantPage({ searchParams }: { searchParams: Promise<{ c?: string }> }) {
  const ctx = await requirePermission("assistant", "view");
  const { c } = await searchParams;
  const supabase = await createUserClient();
  const { data: convs } = await supabase.from("assistant_conversations").select("id,title,updated_at,pending").eq("household_id", ctx.household.id).order("updated_at", { ascending: false }).limit(20);
  const current = c && /^[0-9a-f-]{36}$/i.test(c) ? (convs ?? []).find((x) => x.id === c) ?? null : null;
  const { data: rows } = current ? await supabase.from("assistant_messages").select("role,content").eq("conversation_id", current.id).order("id") : { data: [] };
  const pending = (current?.pending as { actions?: { summary: string }[] } | null)?.actions?.map((a) => ({ summary: a.summary })) ?? null;
  const canUse = ctx.can("assistant", "create") && !!ctx.member && !ctx.isDevice;
  return (
    <>
      <PageHeader title="Assistant" subtitle="Ask about the calendar, meals, lists, chores, house jobs and documents. It asks before changing anything."
        actions={current ? <Link href="/assistant" className={buttonVariants({ variant: "secondary" })}>New chat</Link> : undefined} />
      {!assistantConfigured() ? (
        <Alert tone="info" title="The assistant isn't set up yet">An administrator needs to add an Anthropic API key (<code>ANTHROPIC_API_KEY</code>) to the server. See INTEGRATIONS.md. Nothing is sent anywhere until then.</Alert>
      ) : !canUse ? (
        <Alert tone="info">Your profile doesn&apos;t have access to the assistant.</Alert>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[1fr_16rem]">
          <Card className="p-4 sm:p-6"><AssistantChat key={current?.id ?? "new"} conversationId={current?.id ?? null} initial={visibleTranscript(rows ?? [])} initialPending={pending} /></Card>
          {(convs ?? []).length > 0 && (
            <nav aria-label="Recent chats" className="text-sm">
              <h2 className="mb-2 font-semibold">Recent chats</h2>
              <ul className="space-y-1">{convs!.map((x) => <li key={x.id}><Link href={`/assistant?c=${x.id}`} className={x.id === current?.id ? "font-semibold underline" : "hover:underline"}>{x.title}</Link></li>)}</ul>
              <p className="mt-3 text-xs text-muted">Chats are private to you. Messages and the household details the assistant looks up are sent to Anthropic to generate replies.</p>
            </nav>
          )}
        </div>
      )}
    </>
  );
}
