import { describe, expect, it } from "vitest";
import { stripImageMetadata } from "@/lib/documents/strip-metadata";

const seg = (marker: number, payload: number[]) => [0xff, marker, ((payload.length + 2) >> 8) & 0xff, (payload.length + 2) & 0xff, ...payload];
const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));

describe("photo metadata stripping", () => {
  it("drops EXIF/GPS and comments from JPEG but keeps JFIF, ICC and image data", () => {
    const jfif = seg(0xe0, ascii("JFIF\0\x01\x01"));
    const exif = seg(0xe1, ascii("Exif\0\0GPS 51.5N 0.1W"));
    const icc = seg(0xe2, ascii("ICC_PROFILE\0x"));
    const com = seg(0xfe, ascii("secret comment"));
    const sos = [0xff, 0xda, 0x00, 0x04, 0x01, 0x02, 0x11, 0x22, 0xff, 0x00, 0x33, 0xff, 0xd9];
    const out = stripImageMetadata(new Uint8Array([0xff, 0xd8, ...jfif, ...exif, ...icc, ...com, ...sos]), "image/jpeg")!;
    expect([...out]).toEqual([0xff, 0xd8, ...jfif, ...icc, ...sos]);
    expect(Buffer.from(out).toString("latin1")).not.toContain("GPS");
  });
  it("drops text and eXIf chunks from PNG", () => {
    const chunk = (type: string, data: number[]) => { const len = data.length; return [0, 0, (len >> 8) & 0xff, len & 0xff, ...ascii(type), ...data, 0, 0, 0, 0]; };
    const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
    const ihdr = chunk("IHDR", Array(13).fill(1)), idat = chunk("IDAT", [9, 9]), iend = chunk("IEND", []);
    const out = stripImageMetadata(new Uint8Array([...sig, ...ihdr, ...chunk("tEXt", ascii("Author\0Me")), ...chunk("eXIf", ascii("MM\0*GPS")), ...idat, ...iend]), "image/png")!;
    expect([...out]).toEqual([...sig, ...ihdr, ...idat, ...iend]);
  });
  it("drops EXIF/XMP chunks from WebP and fixes the header", () => {
    const chunk = (type: string, data: number[]) => { const n = data.length; return [...ascii(type), n & 0xff, (n >> 8) & 0xff, 0, 0, ...data, ...(n % 2 ? [0] : [])]; };
    const vp8x = chunk("VP8X", [0x0c | 0x10, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    const img = chunk("VP8 ", [1, 2, 3, 4]);
    const body = [...ascii("WEBP"), ...vp8x, ...img, ...chunk("EXIF", ascii("GPS!")), ...chunk("XMP ", ascii("<x/>"))];
    const n = body.length;
    const out = stripImageMetadata(new Uint8Array([...ascii("RIFF"), n & 0xff, (n >> 8) & 0xff, 0, 0, ...body]), "image/webp")!;
    const expectedBody = [...ascii("WEBP"), ...chunk("VP8X", [0x10, 0, 0, 0, 0, 0, 0, 0, 0, 0]), ...img];
    expect([...out]).toEqual([...ascii("RIFF"), expectedBody.length & 0xff, (expectedBody.length >> 8) & 0xff, 0, 0, ...expectedBody]);
  });
  it("refuses malformed files", () => {
    expect(stripImageMetadata(new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0xff, 0xff]), "image/jpeg")).toBeNull();
    expect(stripImageMetadata(new Uint8Array([1, 2, 3]), "image/png")).toBeNull();
  });
});

describe("photo frame order", () => {
  it("shuffles deterministically per seed and keeps every photo", async () => {
    const { seededShuffle } = await import("@/components/kiosk/photo-frame");
    const items = Array.from({ length: 20 }, (_, i) => i);
    const a = seededShuffle(items, "Kitchen:2026-12-09");
    expect(seededShuffle(items, "Kitchen:2026-12-09")).toEqual(a);
    expect(seededShuffle(items, "Hall:2026-12-09")).not.toEqual(a);
    expect([...a].sort((x, y) => x - y)).toEqual(items);
  });
});
