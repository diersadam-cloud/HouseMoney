import { beforeAll, describe, expect, it, vi } from "vitest";

beforeAll(() => {
  process.env.FORM_SIGNING_SECRET = "x".repeat(40);
  process.env.NEXT_PUBLIC_SUPABASE_URL = "http://127.0.0.1:54321";
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "test-publishable-key-000000";
  process.env.SUPABASE_SECRET_KEY = "test-secret-key-0000000000000";
});

describe("markdown sanitization", () => {
  it("strips scripts, event handlers, raw HTML, and dangerous link schemes", async () => {
    const { renderMarkdown } = await import("@/modules/content/markdown");
    const md = [
      "## Hello <img src=x onerror=alert(1)>",
      "<script>alert(1)</script>",
      '<iframe src="https://evil.example"></iframe>',
      "[click](javascript:alert(1)) [data](data:text/html,<script>alert(1)</script>) [ok](https://example.gov/x) [rel](/tools)",
      "![img](https://evil.example/x.png)",
      "| a | b |\n|---|---:|\n| 1 | 2 |",
    ].join("\n\n");
    const { html, headings } = renderMarkdown(md);
    // Raw HTML becomes inert escaped text; no real tags or attributes survive.
    expect(html).not.toMatch(/<script|<iframe|<img|<[^>]*\son\w+=|href="javascript:|href="data:/i);
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain('href="https://example.gov/x" rel="noopener noreferrer"');
    expect(html).toContain('href="/tools"');
    expect(html).toContain('<div class="table-wrap"><table>');
    expect(headings[0]?.id).toMatch(/^hello/);
  });
});

describe("form bot-friction tokens", () => {
  it("rejects forged, wrong-form, too-fast, and expired tokens", async () => {
    const { issueFormToken, checkFormToken } = await import("@/lib/security/form-token");
    const t0 = 1_800_000_000_000;
    const tok = issueFormToken("newsletter", t0);
    expect(checkFormToken(tok, "newsletter", t0 + 5_000)).toBe("ok");
    expect(checkFormToken(tok, "newsletter", t0 + 1_000)).toBe("too_fast");
    expect(checkFormToken(tok, "newsletter", t0 + 7 * 3600_000)).toBe("expired");
    expect(checkFormToken(tok, "inquiry", t0 + 5_000)).toBe("invalid");
    expect(checkFormToken(tok.replace(/.$/, (c) => (c === "A" ? "B" : "A")), "newsletter", t0 + 5_000)).toBe("invalid");
    expect(checkFormToken(undefined, "newsletter")).toBe("invalid");
  });
});

describe("upload validation", () => {
  it("accepts real PNG/JPEG/WebP/PDF by content and rejects SVG, HTML, executables, and disguised files", async () => {
    const { sniff, validateUpload } = await import("@/lib/security/uploads");
    expect(sniff(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))?.mime).toBe("image/png");
    expect(sniff(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))?.mime).toBe("image/jpeg");
    expect(sniff(new TextEncoder().encode("RIFF\0\0\0\0WEBPVP8 "))?.mime).toBe("image/webp");
    expect(sniff(new TextEncoder().encode("%PDF-1.7"))?.mime).toBe("application/pdf");
    expect(sniff(new TextEncoder().encode("<svg xmlns='http://www.w3.org/2000/svg'>"))).toBeNull();
    expect(sniff(new TextEncoder().encode("<!doctype html>"))).toBeNull();
    expect(sniff(new Uint8Array([0x4d, 0x5a, 0x90, 0x00]))).toBeNull(); // Windows executable
    const fake = new File([new TextEncoder().encode("<svg onload=alert(1)>")], "logo.png", { type: "image/png" });
    expect((await validateUpload(fake, "image")).ok).toBe(false);
    const pdf = new File([new TextEncoder().encode("%PDF-1.7 ...")], "a.pdf", { type: "application/pdf" });
    expect((await validateUpload(pdf, "image")).ok).toBe(false);
    expect((await validateUpload(pdf, "document")).ok).toBe(true);
    const big = new File([new Uint8Array(6 * 1024 * 1024)], "big.png");
    expect((await validateUpload(big, "image")).ok).toBe(false);
  });
});

describe("content parsing", () => {
  it("parses sources and requires https", async () => {
    const { parseSources } = await import("@/modules/content/sources");
    const r = parseSources("Rule | CFPB | https://www.consumerfinance.gov/x | 2026-11-01\nBad | http://insecure.example\nNo title only https://x.example");
    expect(r.sources[0]).toEqual({ title: "Rule", publisher: "CFPB", url: "https://www.consumerfinance.gov/x", accessed_on: "2026-11-01" });
    expect(r.errors.length).toBe(2);
  });

  it("parses chapters and validates YouTube ids", async () => {
    const { parseChapterText, extractYouTubeId, formatTimestamp } = await import("@/modules/content/video");
    expect(parseChapterText("0:00 Intro\n1:02:03 Wrap").chapters).toEqual([{ seconds: 0, title: "Intro" }, { seconds: 3723, title: "Wrap" }]);
    expect(parseChapterText("nope").errors).toHaveLength(1);
    expect(extractYouTubeId("https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10")).toBe("dQw4w9WgXcQ");
    expect(extractYouTubeId("https://youtu.be/dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ");
    expect(extractYouTubeId("dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ");
    expect(extractYouTubeId("https://evil.example/watch?v=dQw4w9WgXcQ")).toBeNull();
    expect(extractYouTubeId("javascript:alert(1)")).toBeNull();
    expect(formatTimestamp(3723)).toBe("1:02:03");
  });
});

describe("safe logging", () => {
  it("drops non-allowlisted fields such as emails, tokens, and financial values", async () => {
    const { log } = await import("@/lib/log");
    const spy = vi.spyOn(console, "log").mockImplementation(() => undefined);
    log.info("test_event", { code: "x", email: "a@b.c", purchasePrice: 350000, token: "secret" } as never);
    const line = String(spy.mock.calls[0]?.[0]);
    spy.mockRestore();
    expect(line).toContain('"code":"x"');
    expect(line).not.toMatch(/a@b\.c|350000|secret/);
  });
});

describe("request helpers", () => {
  it("flags automated user agents", async () => {
    const { looksAutomated } = await import("@/lib/security/request");
    expect(looksAutomated("Googlebot/2.1")).toBe(true);
    expect(looksAutomated(null)).toBe(true);
    expect(looksAutomated("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) Safari/604.1")).toBe(false);
  });
});
