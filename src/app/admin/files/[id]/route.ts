import { NextResponse } from "next/server";
import { getStaffContext } from "@/modules/staff/session";

/** Private campaign documents, downloaded with the staff member's own storage permissions. */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const s = await getStaffContext();
  if (s.state !== "ready" || !s.permissions.has("sponsors.view") || !/^[0-9a-f-]{36}$/.test(id)) return new NextResponse("Forbidden", { status: 403 });
  const { data: doc } = await s.supabase.from("campaign_documents").select("storage_path, file_name, mime_type").eq("id", id).maybeSingle();
  if (!doc) return new NextResponse("Not found", { status: 404 });
  const { data, error } = await s.supabase.storage.from("private-files").download(doc.storage_path);
  if (error || !data) return new NextResponse("Not found", { status: 404 });
  return new NextResponse(data, {
    headers: {
      "Content-Type": doc.mime_type,
      "Content-Disposition": `attachment; filename="${doc.file_name.replace(/"/g, "")}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
