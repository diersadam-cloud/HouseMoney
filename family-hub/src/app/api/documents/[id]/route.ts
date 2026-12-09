import { NextResponse, type NextRequest } from "next/server";
import { getContext } from "@/lib/session";
import { createUserClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { contentDisposition } from "@/lib/documents/files";

/** Streams a document's file after an RLS check on the caller. `?download=1` forces a download. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await getContext();
  if (!ctx) return NextResponse.json({ error: "Sign in" }, { status: 401 });
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const supabase = await createUserClient();
  const { data: doc } = await supabase.from("documents").select("file_path,file_name,mime_type").eq("id", id).eq("household_id", ctx.household.id).maybeSingle();
  if (!doc?.file_path || !doc.mime_type) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const { data: blob, error } = await createAdminClient().storage.from("household-files").download(doc.file_path);
  if (error || !blob) return NextResponse.json({ error: "The file couldn't be read." }, { status: 502 });
  const inline = req.nextUrl.searchParams.get("download") !== "1";
  return new NextResponse(blob.stream(), {
    headers: {
      "content-type": doc.mime_type, "content-length": String(blob.size),
      "content-disposition": contentDisposition(inline ? "inline" : "attachment", doc.file_name ?? "file"),
      "cache-control": "private, no-store", "x-content-type-options": "nosniff",
      "content-security-policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
    },
  });
}
