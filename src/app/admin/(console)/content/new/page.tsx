import { requireStaffPage } from "@/modules/staff/session";
import { AdminTitle } from "@/components/admin/shell";
import { ActionForm } from "@/components/admin/action-form";
import { ContentFields } from "@/components/admin/content-fields";
import { Field, Input } from "@/components/ui/field";
import { createContent } from "@/modules/content/admin-actions";

export const metadata = { title: "New content" };

export default async function NewContent({ searchParams }: { searchParams: Promise<{ kind?: string }> }) {
  const ctx = await requireStaffPage("content.edit");
  const kind = (await searchParams).kind === "video" ? "video" : "article";
  const { data: topics } = await ctx.supabase.from("content_topics").select("slug, name").order("sort_order");
  return (
    <>
      <AdminTitle title={kind === "video" ? "New episode" : "New guide"} intro="Creates revision 1 as a draft. Nothing is public until it's reviewed and published." />
      <ActionForm action={createContent} submitLabel="Create draft" className="max-w-3xl space-y-5">
        <input type="hidden" name="kind" value={kind} />
        <Field id="slug" label="URL slug" hint="Lowercase words joined by hyphens. Can't be changed later.">{(a) => <Input {...a} name="slug" required pattern="[a-z0-9]+(-[a-z0-9]+)*" maxLength={120} className="font-mono" />}</Field>
        <ContentFields kind={kind} topics={topics ?? []} d={{ author_name: ctx.staff.display_name }} />
      </ActionForm>
    </>
  );
}
