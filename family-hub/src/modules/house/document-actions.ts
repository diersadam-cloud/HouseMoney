"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { getContext } from "@/lib/session";
import { createUserClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { MAX_FILE_BYTES, safeFileName, sniffMime, storageKey } from "@/lib/documents/files";
import { stripImageMetadata } from "@/lib/documents/strip-metadata";

type Result<T = object> = { error?: string } & Partial<T>;
const friendly = (m: string) => (/row-level|permission denied/i.test(m) ? "You don't have permission to do that." : m);
const BUCKET = "household-files";
const refresh = () => { revalidatePath("/house/documents"); revalidatePath("/house"); };
const opt = (max: number) => z.string().trim().max(max).nullable().default(null).transform((s) => s || null);
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().default(null).or(z.literal("").transform(() => null));

const docSchema = z.object({
  title: z.string().trim().min(1, "Give it a title").max(120),
  category: z.enum(["warranty", "manual", "receipt", "insurance", "medical", "school", "identity", "other"]),
  visibility: z.enum(["household", "adults"]),
  itemName: opt(120),
  purchasedOn: date,
  expiresOn: date,
  remindDaysBefore: z.coerce.number().int().min(0).max(365).default(30),
  notes: opt(2000),
}).refine((v) => !v.purchasedOn || !v.expiresOn || v.expiresOn >= v.purchasedOn, { message: "The end date is before the purchase date." });

const toRow = (v: z.infer<typeof docSchema>) => ({ title: v.title, category: v.category, visibility: v.visibility, item_name: v.itemName, purchased_on: v.purchasedOn, expires_on: v.expiresOn, remind_days_before: v.remindDaysBefore, notes: v.notes });
const fields = (f: FormData) => Object.fromEntries(["title", "category", "visibility", "itemName", "purchasedOn", "expiresOn", "remindDaysBefore", "notes"].map((k) => [k, f.get(k) ?? null]));

/** Saves details, then (optionally) the file. The row is checked by RLS first; bytes go to the private bucket via the server. */
export async function saveDocument(documentId: string | null, form: FormData): Promise<Result<{ id: string }>> {
  const ctx = await getContext();
  if (!ctx?.can("home", documentId ? "edit" : "create")) return { error: "You don't have permission to do that." };
  if (documentId && !z.uuid().safeParse(documentId).success) return { error: "Invalid document." };
  const v = docSchema.safeParse(fields(form));
  if (!v.success) return { error: v.error.issues[0]?.message ?? "Check the details." };

  const file = form.get("file");
  let upload: { bytes: Uint8Array; mime: NonNullable<ReturnType<typeof sniffMime>>; name: string } | null = null;
  if (file instanceof File && file.size > 0) {
    if (file.size > MAX_FILE_BYTES) return { error: "Files can be up to 20 MB." };
    const raw = new Uint8Array(await file.arrayBuffer());
    const mime = sniffMime(raw.subarray(0, 16));
    if (!mime) return { error: "Upload a PDF or a photo (JPEG, PNG or WebP)." };
    // Photos of documents often carry the phone's location; remove it.
    const bytes = mime === "application/pdf" ? raw : stripImageMetadata(raw, mime);
    if (!bytes) return { error: "That photo couldn't be read." };
    upload = { bytes, mime, name: safeFileName(file.name, mime) };
  }

  const supabase = await createUserClient();
  let id = documentId;
  let oldPath: string | null = null;
  if (id) {
    const { data: prev } = await supabase.from("documents").select("file_path").eq("id", id).maybeSingle();
    if (!prev) return { error: "Document not found." };
    oldPath = prev.file_path;
    const { data, error } = await supabase.from("documents").update(toRow(v.data)).eq("id", id).select("id");
    if (error) return { error: friendly(error.message) };
    if (!data.length) return { error: "You can't change this document." };
  } else {
    const { data, error } = await supabase.from("documents").insert({ household_id: ctx.household.id, created_by_member: ctx.member?.id ?? null, ...toRow(v.data) }).select("id").single();
    if (error || !data) return { error: friendly(error?.message ?? "Could not save.") };
    id = data.id;
  }

  if (upload) {
    const admin = createAdminClient();
    const key = storageKey(ctx.household.id, "documents", `${id}-${crypto.randomUUID().slice(0, 8)}`, upload.mime);
    const { error: upErr } = await admin.storage.from(BUCKET).upload(key, upload.bytes, { contentType: upload.mime, upsert: false });
    if (upErr) {
      if (!documentId) await admin.from("documents").delete().eq("id", id);
      return { error: `The file couldn't be stored: ${upErr.message}` };
    }
    await admin.from("documents").update({ file_path: key, file_name: upload.name, mime_type: upload.mime, size_bytes: upload.bytes.byteLength }).eq("id", id);
    if (oldPath) await admin.storage.from(BUCKET).remove([oldPath]); // replaced by the new file
  }
  refresh();
  return { id: id! };
}

/** Deletes the record and its file. The UI asks for confirmation first. */
export async function deleteDocument(documentId: string): Promise<Result> {
  const ctx = await getContext();
  if (!ctx || !z.uuid().safeParse(documentId).success) return { error: "Invalid document." };
  const supabase = await createUserClient();
  const { data, error } = await supabase.from("documents").delete().eq("id", documentId).select("id,title,file_path");
  if (error) return { error: friendly(error.message) };
  if (!data.length) return { error: "You can't delete this document." };
  const admin = createAdminClient();
  if (data[0]!.file_path) await admin.storage.from(BUCKET).remove([data[0]!.file_path]);
  await admin.from("audit_logs").insert({ household_id: ctx.household.id, actor_user_id: ctx.userId, actor_member_id: ctx.member?.id ?? null, actor_device_id: ctx.deviceId, action: "document.deleted", entity_type: "document", entity_id: documentId, details: { title: data[0]!.title } });
  refresh();
  return {};
}
