/** File checks for uploads. The type is decided from the file's first bytes, not its name or the browser's claim. */
export const MAX_FILE_BYTES = 20 * 1024 * 1024;
export type AllowedMime = "application/pdf" | "image/jpeg" | "image/png" | "image/webp";
const EXT: Record<AllowedMime, string> = { "application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

export function sniffMime(head: Uint8Array): AllowedMime | null {
  const b = (i: number) => head[i] ?? -1;
  if (b(0) === 0x25 && b(1) === 0x50 && b(2) === 0x44 && b(3) === 0x46 && b(4) === 0x2d) return "application/pdf"; // %PDF-
  if (b(0) === 0xff && b(1) === 0xd8 && b(2) === 0xff) return "image/jpeg";
  if (b(0) === 0x89 && b(1) === 0x50 && b(2) === 0x4e && b(3) === 0x47 && b(4) === 0x0d && b(5) === 0x0a && b(6) === 0x1a && b(7) === 0x0a) return "image/png";
  if (b(0) === 0x52 && b(1) === 0x49 && b(2) === 0x46 && b(3) === 0x46 && b(8) === 0x57 && b(9) === 0x45 && b(10) === 0x42 && b(11) === 0x50) return "image/webp"; // RIFF....WEBP
  return null;
}

/** A display name kept for downloads: no paths, control or quote characters, sensible length, extension matching the real type. */
export function safeFileName(raw: string, mime: AllowedMime): string {
  const base = (raw.split(/[\\/]/).pop() ?? "").replace(/[\u0000-\u001f\u007f"<>:|?*]/g, "").replace(/\s+/g, " ").trim().replace(/\.[A-Za-z0-9]{1,5}$/, "");
  return `${(base || "file").slice(0, 120)}.${EXT[mime]}`;
}

/** Storage key: never derived from the user's file name. */
export const storageKey = (householdId: string, kind: "documents" | "photos", id: string, mime: AllowedMime) => `${householdId}/${kind}/${id}.${EXT[mime]}`;

/** Content-Disposition with an ASCII fallback and RFC 5987 UTF-8 name. */
export function contentDisposition(kind: "inline" | "attachment", name: string): string {
  const ascii = name.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  return `${kind}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`;
}
