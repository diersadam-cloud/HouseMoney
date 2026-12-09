"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { getContext } from "@/lib/session";
import { createUserClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { MAX_FILE_BYTES, sniffMime, storageKey } from "@/lib/documents/files";
import { stripImageMetadata } from "@/lib/documents/strip-metadata";

type Result<T = object> = { error?: string } & Partial<T>;
const BUCKET = "household-files";
const refresh = () => { revalidatePath("/photos"); revalidatePath("/display"); };
const friendly = (m: string) => (/row-level|permission denied/i.test(m) ? "You don't have permission to do that." : m);

/** Uploads one or more photos (JPEG/PNG/WebP, ≤ 20 MB each). Location and other metadata are removed first. */
export async function uploadPhotos(form: FormData): Promise<Result<{ added: number; skipped: string[] }>> {
  const ctx = await getContext();
  if (!ctx?.member || !ctx.can("photos", "create")) return { error: "You don't have permission to add photos." };
  const files = form.getAll("photos").filter((f): f is File => f instanceof File && f.size > 0);
  if (!files.length) return { error: "Choose at least one photo." };
  if (files.length > 30) return { error: "Add up to 30 photos at a time." };
  const caption = String(form.get("caption") ?? "").trim().slice(0, 200) || null;
  const admin = createAdminClient();
  const skipped: string[] = [];
  let added = 0;
  for (const f of files) {
    if (f.size > MAX_FILE_BYTES) { skipped.push(`${f.name} (over 20 MB)`); continue; }
    const raw = new Uint8Array(await f.arrayBuffer());
    const mime = sniffMime(raw.subarray(0, 16));
    if (!mime || mime === "application/pdf") { skipped.push(`${f.name} (not a JPEG, PNG or WebP photo)`); continue; }
    const clean = stripImageMetadata(raw, mime);
    if (!clean) { skipped.push(`${f.name} (couldn't be read)`); continue; }
    const key = storageKey(ctx.household.id, "photos", crypto.randomUUID(), mime);
    const { error: upErr } = await admin.storage.from(BUCKET).upload(key, clean, { contentType: mime, upsert: false });
    if (upErr) { skipped.push(`${f.name} (${upErr.message})`); continue; }
    const { error } = await admin.from("photos").insert({ household_id: ctx.household.id, file_path: key, mime_type: mime, size_bytes: clean.byteLength, caption, uploaded_by_member: ctx.member.id });
    if (error) { await admin.storage.from(BUCKET).remove([key]); skipped.push(`${f.name} (not saved)`); continue; }
    added++;
  }
  refresh();
  return added ? { added, skipped } : { error: `No photos were added: ${skipped.join("; ")}` };
}

export async function updatePhoto(id: string, input: unknown): Promise<Result> {
  const v = z.object({ caption: z.string().trim().max(200).transform((s) => s || null), onFrame: z.boolean() }).safeParse(input);
  if (!z.uuid().safeParse(id).success || !v.success) return { error: "Check the caption." };
  const supabase = await createUserClient();
  const { data, error } = await supabase.from("photos").update({ caption: v.data.caption, on_frame: v.data.onFrame }).eq("id", id).select("id");
  if (error) return { error: friendly(error.message) };
  if (!data.length) return { error: "You can only change photos you added." };
  refresh();
  return {};
}

export async function deletePhoto(id: string): Promise<Result> {
  if (!z.uuid().safeParse(id).success) return { error: "Invalid photo." };
  const supabase = await createUserClient();
  const { data, error } = await supabase.from("photos").delete().eq("id", id).select("file_path");
  if (error) return { error: friendly(error.message) };
  if (!data.length) return { error: "You can only delete photos you added." };
  await createAdminClient().storage.from(BUCKET).remove([data[0]!.file_path]);
  refresh();
  return {};
}
