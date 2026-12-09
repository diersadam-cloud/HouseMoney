import { requirePermission } from "@/lib/session";
import { createUserClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/shell/page-header";
import { PhotoGallery } from "@/components/photos/gallery";

export const metadata = { title: "Photos" };

export default async function PhotosPage() {
  const ctx = await requirePermission("photos", "view");
  const supabase = await createUserClient();
  const { data } = await supabase.from("photos").select("id,caption,on_frame,uploaded_by_member,created_at").eq("household_id", ctx.household.id).order("created_at", { ascending: false }).limit(500);
  return (
    <>
      <PageHeader title="Photos" subtitle="Family photos for the wall display's photo frame. Turn it on per display in Device management." />
      <PhotoGallery canAdd={ctx.can("photos", "create") && !!ctx.member} canManageAll={ctx.can("photos", "delete")}
        photos={(data ?? []).map((p) => ({ id: p.id, caption: p.caption, onFrame: p.on_frame, mine: !!ctx.member && p.uploaded_by_member === ctx.member.id && ctx.can("photos", "create"), createdAt: p.created_at }))} />
    </>
  );
}
