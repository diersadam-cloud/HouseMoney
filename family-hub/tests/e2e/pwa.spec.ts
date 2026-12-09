import { test, expect } from "./fixtures";

test("installable on iPhone and Android: icons, splash screens and manifest are served", async ({ page, request }) => {
  await page.goto("/login");
  const apple = page.locator('link[rel="apple-touch-icon"]');
  await expect(apple).toHaveAttribute("href", "/pwa/apple-touch-icon.png");
  await expect(page.locator('meta[name="apple-mobile-web-app-capable"], meta[name="mobile-web-app-capable"]').first()).toHaveAttribute("content", "yes");
  await expect(page.locator('meta[name="apple-mobile-web-app-status-bar-style"]')).toHaveAttribute("content", "black-translucent");
  const splash = page.locator('link[rel="apple-touch-startup-image"]');
  await expect(splash).toHaveCount(15);
  const hrefs = [await apple.getAttribute("href"), ...(await splash.evaluateAll((ls) => ls.map((l) => l.getAttribute("href"))))];
  for (const href of hrefs) {
    const r = await request.get(href!);
    expect(r.status(), href!).toBe(200);
    expect(r.headers()["content-type"]).toContain("image/png");
  }
  const manifest = await (await request.get("/manifest.webmanifest")).json();
  expect(manifest.display).toBe("standalone");
  expect(manifest.icons.map((i: { purpose: string; sizes: string }) => `${i.purpose}:${i.sizes}`)).toEqual(expect.arrayContaining(["any:192x192", "any:512x512", "maskable:512x512"]));
  expect((await request.get("/offline-display.html")).status()).toBe(200);
});
