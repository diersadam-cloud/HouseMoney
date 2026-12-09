import { NextResponse } from "next/server";
import { zipSync, type Zippable } from "fflate";
import { getContext } from "@/lib/session";
import { createUserClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export const maxDuration = 300;

/**
 * Every stored document file and photo the caller can see (RLS), as a ZIP: files/<document id>-<name>, photos/<photo id>.<ext>.
 * Same audience as the JSON export (owners/admins). Built in memory, so it is meant for
 * household-sized libraries (each file is at most 20 MB).
 */
export async function GET() {
  const ctx = await getContext();
  if (!ctx?.member || ctx.isDevice || !ctx.can("settings", "manage")) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const supabase = await createUserClient();
  const { data: docs, error } = await supabase.from("documents").select("id,file_path,file_name").eq("household_id", ctx.household.id).not("file_path", "is", null);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const storage = createAdminClient().storage.from("household-files");
  const files: Zippable = {};
  const missing: string[] = [];
  for (const d of docs ?? []) {
    const { data: blob } = await storage.download(d.file_path!);
    if (!blob) { missing.push(d.id); continue; }
    files[`files/${d.id}-${d.file_name ?? "file"}`] = [new Uint8Array(await blob.arrayBuffer()), { level: 0 }];
  }
  const { data: photos } = await supabase.from("photos").select("id,file_path").eq("household_id", ctx.household.id);
  for (const p of photos ?? []) {
    const { data: blob } = await storage.download(p.file_path);
    if (!blob) { missing.push(p.id); continue; }
    files[`photos/${p.id}.${p.file_path.split(".").pop()}`] = [new Uint8Array(await blob.arrayBuffer()), { level: 0 }];
  }
  files["README.txt"] = new TextEncoder().encode(`Family Hub document files, exported ${new Date().toISOString()}.\nMatch each file to its details in the JSON export by the document or photo id in its name.\n${missing.length ? `Could not read: ${missing.join(", ")}\n` : ""}`);
  const zip = zipSync(files);
  const name = `family-hub-files-${new Date().toISOString().slice(0, 10)}.zip`;
  return new NextResponse(Buffer.from(zip), { headers: { "content-type": "application/zip", "content-disposition": `attachment; filename="${name}"`, "cache-control": "no-store" } });
}
