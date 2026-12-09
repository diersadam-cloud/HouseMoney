import { NextResponse } from "next/server";
import { getContext } from "@/lib/session";
import { createUserClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

/** A photo's bytes, after an RLS check. Photos never change once stored, so browsers may keep them privately. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await getContext();
  if (!ctx) return NextResponse.json({ error: "Sign in" }, { status: 401 });
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const supabase = await createUserClient();
  const { data: p } = await supabase.from("photos").select("file_path,mime_type").eq("id", id).eq("household_id", ctx.household.id).maybeSingle();
  if (!p) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const { data: blob } = await createAdminClient().storage.from("household-files").download(p.file_path);
  if (!blob) return NextResponse.json({ error: "The photo couldn't be read." }, { status: 502 });
  return new NextResponse(blob.stream(), {
    headers: { "content-type": p.mime_type, "content-length": String(blob.size), "cache-control": "private, max-age=86400", "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'; sandbox" },
  });
}
