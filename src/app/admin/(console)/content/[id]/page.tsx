import Link from "next/link";
import { notFound } from "next/navigation";
import { requireStaffPage } from "@/modules/staff/session";
import { AdminTitle, StatusBadge } from "@/components/admin/shell";
import { ActionForm } from "@/components/admin/action-form";
import { ContentFields } from "@/components/admin/content-fields";
import { Field, Input, Textarea } from "@/components/ui/field";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { publishRevision, reviewRevision, saveRevision, submitForReview, unpublishContent } from "@/modules/content/admin-actions";
import { formatSources } from "@/modules/content/sources";
import { parseChapters, formatTimestamp } from "@/modules/content/video";
import { formatDate } from "@/lib/utils";

export const metadata = { title: "Edit content" };

export default async function EditContent({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ created?: string }> }) {
  const ctx = await requireStaffPage("content.view");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const db = ctx.supabase;
  const { data: item } = await db.from("content_items").select("*").eq("id", id).maybeSingle();
  if (!item) notFound();
  const [{ data: revisions }, { data: decisions }, { data: topics }, { data: staff }, { data: live }] = await Promise.all([
    db.from("content_revisions").select("*").eq("content_id", id).order("revision_number", { ascending: false }),
    db.from("review_decisions").select("*").eq("content_id", id).order("decided_at", { ascending: false }),
    db.from("content_topics").select("slug, name").order("sort_order"),
    db.from("staff_members").select("user_id, display_name"),
    db.from("published_content").select("revision_id, published_at").eq("content_id", id).maybeSingle(),
  ]);
  const current = revisions?.find((r) => r.id === item.current_revision_id);
  if (!current) notFound();
  const { data: sources } = await db.from("source_references").select("*").eq("revision_id", current.id).order("position");
  const names = new Map((staff ?? []).map((s) => [s.user_id, s.display_name]));
  const p = ctx.permissions;
  const isAuthor = current.created_by === ctx.userId;
  const nextYear = new Date(Date.now() + 365 * 864e5).toISOString().slice(0, 10);
  const tomorrow = new Date(Date.now() + 864e5).toISOString().slice(0, 10);
  const publicPath = `/${item.kind === "video" ? "videos" : "learn"}/${item.slug}`;
  const chaptersText = parseChapters(current.chapters).map((c) => `${formatTimestamp(c.seconds)} ${c.title}`).join("\n");

  return (
    <>
      <AdminTitle
        title={current.title}
        intro={<span className="font-mono text-sm">{publicPath}</span>}
        actions={<Link href={`/admin/content/${id}/preview`} className="inline-flex h-10 items-center rounded-lg border border-navy/25 bg-white px-4 text-sm font-semibold text-navy">Preview current revision</Link>}
      />
      {(await searchParams).created && <Alert tone="success" className="mb-6">Draft created.</Alert>}
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <section aria-labelledby="edit-h">
          <h2 id="edit-h" className="sr-only">Edit</h2>
          {current.review_items && <Alert tone="warning" title="Open review items" className="mb-5"><p className="whitespace-pre-line">{current.review_items}</p></Alert>}
          {p.has("content.edit") ? (
            <ActionForm action={saveRevision} submitLabel="Save as new revision" className="space-y-5">
              <input type="hidden" name="content_id" value={id} />
              <input type="hidden" name="base_revision_id" value={current.id} />
              <input type="hidden" name="kind" value={item.kind} />
              <ContentFields kind={item.kind} topics={topics ?? []} isRevision d={{ ...current, chapters: chaptersText, sources: formatSources(sources ?? []) }} />
            </ActionForm>
          ) : (
            <Alert tone="info">Your role can review and publish but not edit. Use the preview to read this revision.</Alert>
          )}
        </section>
        <aside className="space-y-5">
          <div className="rounded-xl border border-line bg-white p-4">
            <h2 className="text-lg font-semibold">Workflow</h2>
            <p className="mt-2 flex flex-wrap items-center gap-2 text-sm">Status <StatusBadge status={item.status} /> {item.is_demo && <Badge tone="danger">demo fixture</Badge>}</p>
            <p className="mt-1 text-sm text-muted">Current revision #{current.revision_number} by {names.get(current.created_by ?? "") ?? "system import"}</p>
            <p className="mt-1 text-sm text-muted">{live ? <>Live: revision #{revisions?.find((r) => r.id === live.revision_id)?.revision_number} (published {formatDate(live.published_at)}) — <Link href={publicPath} className="underline">view</Link></> : "Not live"}</p>

            <div className="mt-4 space-y-4">
              {item.status === "draft" && p.has("content.edit") && (
                <ActionForm action={submitForReview} submitLabel="Submit for review" variant="navy">
                  <input type="hidden" name="content_id" value={id} /><input type="hidden" name="revision_id" value={current.id} />
                </ActionForm>
              )}
              {item.status === "submitted" && p.has("content.review") && (isAuthor ? (
                <p className="text-sm text-muted">You wrote this revision, so another qualified reviewer must review it.</p>
              ) : (
                <ActionForm action={reviewRevision} submitLabel="Record review decision" variant="navy">
                  <input type="hidden" name="content_id" value={id} /><input type="hidden" name="revision_id" value={current.id} />
                  <fieldset className="space-y-1 text-sm"><legend className="font-semibold text-navy">Decision for revision #{current.revision_number}</legend>
                    <label className="flex gap-2"><input type="radio" name="decision" value="approved" defaultChecked className="accent-teal" /> Approve this exact revision</label>
                    <label className="flex gap-2"><input type="radio" name="decision" value="changes_requested" className="accent-teal" /> Request changes</label>
                  </fieldset>
                  <Field id="next_review_due" label="Next review due" hint="Required for approval.">{(a) => <Input {...a} type="date" name="next_review_due" defaultValue={nextYear} min={tomorrow} />}</Field>
                  <Field id="notes" label="Notes" optional>{(a) => <Textarea {...a} name="notes" rows={3} maxLength={4000} />}</Field>
                </ActionForm>
              ))}
              {item.status === "submitted" && !p.has("content.review") && <p className="text-sm text-muted">Waiting for a qualified reviewer.</p>}
              {item.status === "reviewed" && (p.has("content.publish") ? (
                <ActionForm action={publishRevision} submitLabel={`Publish revision #${current.revision_number}`} confirm="Publish this approved revision to the public site?">
                  <input type="hidden" name="content_id" value={id} /><input type="hidden" name="revision_id" value={current.id} />
                </ActionForm>
              ) : <p className="text-sm text-muted">Approved. Waiting for someone with publishing permission.</p>)}
              {live && p.has("content.publish") && (
                <ActionForm action={unpublishContent} submitLabel="Unpublish" variant="danger" confirm="Remove this page from the public site now?">
                  <input type="hidden" name="content_id" value={id} /><input type="hidden" name="kind" value={item.kind} /><input type="hidden" name="slug" value={item.slug} />
                  <Field id="reason" label="Reason (recorded in audit history)">{(a) => <Input {...a} name="reason" required minLength={3} maxLength={300} />}</Field>
                </ActionForm>
              )}
            </div>
          </div>
          <div className="rounded-xl border border-line bg-white p-4">
            <h2 className="text-lg font-semibold">Revision history</h2>
            <ol className="mt-3 space-y-3 text-sm">
              {revisions?.map((r) => {
                const ds = decisions?.filter((d) => d.revision_id === r.id) ?? [];
                return (
                  <li key={r.id} className="border-b border-line/60 pb-2 last:border-0">
                    <p className="font-semibold">#{r.revision_number} {r.id === live?.revision_id && <Badge tone="success">live</Badge>} {r.is_correction && <Badge tone="amber">correction</Badge>}</p>
                    <p className="text-muted">{formatDate(r.created_at)} · {names.get(r.created_by ?? "") ?? "system import"}</p>
                    {r.change_note && <p>{r.change_note}</p>}
                    {ds.map((d) => <p key={d.id} className="text-muted">{d.decision === "approved" ? "✓ Approved" : "↺ Changes requested"} by {d.reviewer_name}, {formatDate(d.decided_at)}{d.notes ? ` — ${d.notes}` : ""}</p>)}
                    <Link href={`/admin/content/${id}/preview?rev=${r.id}`} className="text-teal-dark underline">Preview</Link>
                  </li>
                );
              })}
            </ol>
          </div>
        </aside>
      </div>
    </>
  );
}
