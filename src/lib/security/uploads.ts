import { randomUUID } from "node:crypto";

/**
 * Upload validation by CONTENT, not by the browser-supplied type or name.
 * Allowed: PNG, JPEG, WebP images; PDF documents (private bucket only).
 * Rejected: SVG (scriptable), HTML, executables, archives, anything else.
 */
export type AllowedKind = "image" | "document";
const LIMITS = { image: 5 * 1024 * 1024, document: 10 * 1024 * 1024 };

export function sniff(buf: Uint8Array): { mime: string; ext: string } | null {
  const b = (i: number) => buf[i] ?? -1;
  if (b(0) === 0x89 && b(1) === 0x50 && b(2) === 0x4e && b(3) === 0x47 && b(4) === 0x0d && b(5) === 0x0a) return { mime: "image/png", ext: "png" };
  if (b(0) === 0xff && b(1) === 0xd8 && b(2) === 0xff) return { mime: "image/jpeg", ext: "jpg" };
  if (b(0) === 0x52 && b(1) === 0x49 && b(2) === 0x46 && b(3) === 0x46 && b(8) === 0x57 && b(9) === 0x45 && b(10) === 0x42 && b(11) === 0x50) return { mime: "image/webp", ext: "webp" };
  if (b(0) === 0x25 && b(1) === 0x50 && b(2) === 0x44 && b(3) === 0x46 && b(4) === 0x2d) return { mime: "application/pdf", ext: "pdf" };
  return null;
}

export async function validateUpload(file: File | null, kind: AllowedKind): Promise<{ ok: true; bytes: Uint8Array; mime: string; ext: string; size: number } | { ok: false; error: string }> {
  if (!file || file.size === 0) return { ok: false, error: "Choose a file to upload." };
  if (file.size > LIMITS[kind]) return { ok: false, error: `Files must be ${LIMITS[kind] / 1024 / 1024} MB or smaller.` };
  const bytes = new Uint8Array(await file.arrayBuffer());
  const t = sniff(bytes);
  if (!t) return { ok: false, error: "Unsupported file. Use PNG, JPEG, or WebP images" + (kind === "document" ? ", or PDF documents." : ".") };
  if (kind === "image" && t.mime === "application/pdf") return { ok: false, error: "Creative images must be PNG, JPEG, or WebP." };
  return { ok: true, bytes, mime: t.mime, ext: t.ext, size: file.size };
}

/** Unguessable object path; never derived from the user's file name. */
export function objectPath(prefix: "content" | "creatives" | "campaigns", scope: string, ext: string) {
  return `${prefix}/${scope}/${randomUUID()}.${ext}`;
}

export function safeFileName(name: string) {
  return name.replace(/[^\w.\- ]+/g, "_").slice(0, 120) || "file";
}
