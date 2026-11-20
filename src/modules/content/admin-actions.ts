"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { describeError, requireStaffAction, type ActionResult } from "@/modules/staff/session";
import { parseSources } from "./sources";
import { extractYouTubeId, parseChapterText } from "./video";

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const TOOLS = ["", "mortgage-payment", "affordability", "cash-to-close"] as const;

const fieldsSchema = z.object({
  title: z.string().trim().min(1, "Title is required.").max(200),
  summary: z.string().trim().min(1, "Summary is required.").max(600),
  body_markdown: z.string().max(200000, "Body is too long."),
  topic: z.string().regex(/^[a-z0-9-]{2,40}$/, "Choose a topic."),
  author_name: z.string().trim().min(1, "Author is required.").max(120),
  related_tool: z.enum(TOOLS),
  related_slugs: z.array(z.string().regex(SLUG)).max(10),
  change_note: z.string().trim().max(500),
  is_correction: z.boolean(),
  correction_note: z.string().trim().max(600),
  review_items: z.string().trim().max(4000),
  transcript: z.string().max(300000),
  sponsorship_disclosure: z.string().trim().max(600),
});

function readFields(fd: FormData, kind: "article" | "video") {
  const s = (k: string) => String(fd.get(k) ?? "");
  const parsed = fieldsSchema.safeParse({
    title: s("title"),
    summary: s("summary"),
    body_markdown: s("body_markdown"),
    topic: s("topic"),
    author_name: s("author_name"),
    related_tool: s("related_tool"),
    related_slugs: s("related_slugs").split(/[\s,]+/).map((x) => x.trim()).filter(Boolean),
    change_note: s("change_note"),
    is_correction: fd.get("is_correction") === "on",
    correction_note: s("correction_note"),
    review_items: s("review_items"),
    transcript: s("transcript"),
    sponsorship_disclosure: s("sponsorship_disclosure"),
  });
  if (!parsed.success) return { error: parsed.error.issues.map((i) => i.message).join(" ") };
  if (parsed.data.is_correction && !parsed.data.correction_note) return { error: "A correction needs a public correction note." };
  const { sources, errors } = parseSources(s("sources"));
  if (errors.length) return { error: errors.join(" ") };
  let youtube_id: string | null = null;
  let chapters: { seconds: number; title: string }[] = [];
  if (kind === "video") {
    youtube_id = extractYouTubeId(s("youtube_id"));
    if (!youtube_id) return { error: "Enter a valid YouTube video ID or URL." };
    const ch = parseChapterText(s("chapters"));
    if (ch.errors.length) return { error: ch.errors.join(" ") };
    chapters = ch.chapters;
  }
  return { fields: { ...parsed.data, related_tool: parsed.data.related_tool || null, youtube_id, chapters }, sources };
}

function revalidatePublic(kind: string, slug: string) {
  revalidatePath("/", "layout");
  revalidatePath(kind === "video" ? `/videos/${slug}` : `/learn/${slug}`);
}

export async function createContent(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  let id: string;
  try {
    const ctx = await requireStaffAction("content.edit");
    const kind = fd.get("kind") === "video" ? "video" : "article";
    const slug = String(fd.get("slug") ?? "").trim();
    if (!SLUG.test(slug) || slug.length > 120) return { ok: false, error: "Use a slug of lowercase letters, numbers, and single hyphens." };
    const r = readFields(fd, kind);
    if ("error" in r) return { ok: false, error: r.error! };
    const { data, error } = await ctx.supabase.rpc("content_create", { p_kind: kind, p_slug: slug, p_fields: r.fields, p_sources: r.sources });
    if (error) return { ok: false, error: describeError(error) };
    id = data.id;
  } catch (e) {
    return { ok: false, error: describeError(e) };
  }
  redirect(`/admin/content/${id}?created=1`);
}

export async function saveRevision(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const ctx = await requireStaffAction("content.edit");
    const contentId = z.uuid().parse(fd.get("content_id"));
    const base = z.uuid().parse(fd.get("base_revision_id"));
    const kind = fd.get("kind") === "video" ? "video" : "article";
    const r = readFields(fd, kind);
    if ("error" in r) return { ok: false, error: r.error! };
    const { data, error } = await ctx.supabase.rpc("content_save_revision", {
      p_content_id: contentId,
      p_base_revision_id: base,
      p_fields: r.fields,
      p_sources: r.sources,
    });
    if (error) return { ok: false, error: describeError(error) };
    revalidatePath(`/admin/content/${contentId}`);
    return { ok: true, message: `Saved as revision ${data.revision_number}. The live version (if any) is unchanged until this revision is reviewed and published.` };
  } catch (e) {
    return { ok: false, error: describeError(e) };
  }
}

export async function submitForReview(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const ctx = await requireStaffAction("content.edit");
    const { error } = await ctx.supabase.rpc("content_submit", { p_content_id: z.uuid().parse(fd.get("content_id")), p_revision_id: z.uuid().parse(fd.get("revision_id")) });
    if (error) return { ok: false, error: describeError(error) };
    revalidatePath(`/admin/content/${fd.get("content_id")}`);
    return { ok: true, message: "Submitted for review." };
  } catch (e) {
    return { ok: false, error: describeError(e) };
  }
}

export async function reviewRevision(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const ctx = await requireStaffAction("content.review");
    const decision = fd.get("decision") === "approved" ? "approved" : "changes_requested";
    const due = String(fd.get("next_review_due") ?? "");
    const { error } = await ctx.supabase.rpc("content_review", {
      p_revision_id: z.uuid().parse(fd.get("revision_id")),
      p_decision: decision,
      p_notes: String(fd.get("notes") ?? "").slice(0, 4000),
      p_next_review_due: (/^\d{4}-\d{2}-\d{2}$/.test(due) ? due : null) as string,
    });
    if (error) return { ok: false, error: describeError(error) };
    revalidatePath(`/admin/content/${fd.get("content_id")}`);
    return { ok: true, message: decision === "approved" ? "Approved this exact revision." : "Changes requested; the item is back in draft." };
  } catch (e) {
    return { ok: false, error: describeError(e) };
  }
}

export async function publishRevision(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const ctx = await requireStaffAction("content.publish");
    const { data, error } = await ctx.supabase.rpc("content_publish", { p_content_id: z.uuid().parse(fd.get("content_id")), p_revision_id: z.uuid().parse(fd.get("revision_id")) });
    if (error) return { ok: false, error: describeError(error) };
    revalidatePublic(data.kind, data.slug);
    revalidatePath(`/admin/content/${fd.get("content_id")}`);
    return { ok: true, message: "Published. The public page now shows this revision." };
  } catch (e) {
    return { ok: false, error: describeError(e) };
  }
}

export async function unpublishContent(_prev: ActionResult | null, fd: FormData): Promise<ActionResult> {
  try {
    const ctx = await requireStaffAction("content.publish");
    const { error } = await ctx.supabase.rpc("content_unpublish", { p_content_id: z.uuid().parse(fd.get("content_id")), p_reason: String(fd.get("reason") ?? "") });
    if (error) return { ok: false, error: describeError(error) };
    revalidatePublic(String(fd.get("kind")), String(fd.get("slug")));
    revalidatePath(`/admin/content/${fd.get("content_id")}`);
    return { ok: true, message: "Unpublished. The public page now returns “not found”." };
  } catch (e) {
    return { ok: false, error: describeError(e) };
  }
}
