import { notFound } from "next/navigation";
import { connection } from "next/server";
import Link from "next/link";
import { requireStaffPage } from "@/modules/staff/session";
import { renderMarkdown } from "@/modules/content/markdown";
import { Alert } from "@/components/ui/alert";
import { Sources } from "@/components/site/article-meta";

export const metadata = { title: "Preview", robots: { index: false, follow: false } };

/** Authenticated, uncached draft preview (noindex is not the protection; auth is). */
export default async function Preview({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ rev?: string }> }) {
  await connection();
  const ctx = await requireStaffPage("content.view");
  const { id } = await params;
  const { rev } = await searchParams;
  const { data: item } = await ctx.supabase.from("content_items").select("id, kind, slug, current_revision_id").eq("id", id).maybeSingle();
  if (!item) notFound();
  const revId = rev && /^[0-9a-f-]{36}$/.test(rev) ? rev : item.current_revision_id;
  const { data: r } = await ctx.supabase.from("content_revisions").select("*").eq("id", revId!).eq("content_id", id).maybeSingle();
  if (!r) notFound();
  const { data: sources } = await ctx.supabase.from("source_references").select("title, publisher, url, accessed_on").eq("revision_id", r.id).order("position");
  const { html } = renderMarkdown(r.body_markdown);
  return (
    <>
      <Alert tone="warning" title={`Private preview — revision #${r.revision_number}`} className="mb-8">
        This preview is visible only to signed-in staff and is never cached. <Link href={`/admin/content/${id}`} className="underline">Back to editor</Link>
      </Alert>
      <article className="rounded-2xl bg-paper p-2">
        <h1 className="text-4xl font-semibold">{r.title}</h1>
        <p className="mt-3 text-xl text-muted">{r.summary}</p>
        <p className="mt-2 text-sm">By {r.author_name}</p>
        {r.youtube_id && <p className="mt-4 font-mono text-sm">YouTube ID: {r.youtube_id}</p>}
        {r.sponsorship_disclosure && <Alert tone="warning" title="Sponsorship disclosure" className="mt-4">{r.sponsorship_disclosure}</Alert>}
        <div className="prose-hm mt-8" dangerouslySetInnerHTML={{ __html: html }} />
        {r.transcript && <details className="mt-8"><summary className="font-semibold">Transcript</summary><p className="mt-3 whitespace-pre-line">{r.transcript}</p></details>}
        <Sources sources={sources ?? []} />
      </article>
    </>
  );
}
