import { describe, expect, it } from "vitest";
import { contentDisposition, safeFileName, sniffMime, storageKey } from "@/lib/documents/files";

const bytes = (...b: number[]) => new Uint8Array(b);
describe("upload checks", () => {
  it("decides the type from the first bytes", () => {
    expect(sniffMime(new TextEncoder().encode("%PDF-1.7\n"))).toBe("application/pdf");
    expect(sniffMime(bytes(0xff, 0xd8, 0xff, 0xe0))).toBe("image/jpeg");
    expect(sniffMime(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))).toBe("image/png");
    expect(sniffMime(new TextEncoder().encode("RIFF\0\0\0\0WEBPVP8 "))).toBe("image/webp");
    expect(sniffMime(new TextEncoder().encode("<html><script>"))).toBeNull();
    expect(sniffMime(new TextEncoder().encode("<svg xmlns="))).toBeNull();
    expect(sniffMime(bytes())).toBeNull();
  });
  it("cleans names and never uses them for storage keys", () => {
    expect(safeFileName("../../etc/passwd.pdf", "application/pdf")).toBe("passwd.pdf");
    expect(safeFileName('C:\\Users\\me\\Dish"washer manual.exe', "application/pdf")).toBe("Dishwasher manual.pdf");
    expect(safeFileName("", "image/png")).toBe("file.png");
    expect(storageKey("hh", "documents", "abc", "image/jpeg")).toBe("hh/documents/abc.jpg");
  });
  it("builds a safe Content-Disposition", () => {
    expect(contentDisposition("attachment", 'Garantie “Kühlschrank”.pdf')).toBe(`attachment; filename="Garantie _K_hlschrank_.pdf"; filename*=UTF-8''Garantie%20%E2%80%9CK%C3%BChlschrank%E2%80%9D.pdf`);
  });
});
