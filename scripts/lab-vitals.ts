/**
 * LAB performance check (not field data). Mobile viewport, 4x CPU slowdown,
 * ~"Fast 4G" network (RTT 150 ms, 1.6 Mbps down). Reports LCP, CLS, and the
 * slowest input-to-next-paint observed while typing into a calculator field.
 *   pnpm build && pnpm start -p 3100 &   then   pnpm lab:vitals [--base http://127.0.0.1:3100]
 */
import { chromium } from "@playwright/test";
import { arg } from "./lib/clients";

const base = arg("base") ?? "http://127.0.0.1:3100";
const pages = ["/", "/tools/mortgage-payment", "/tools/affordability", "/learn/what-your-mortgage-payment-includes"];

const browser = await chromium.launch();
const rows: string[] = [];
for (const p of pages) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 });
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  await page.addInitScript(() => {
    const w = window as unknown as { __lcp: number; __cls: number; __inp: number };
    w.__lcp = 0; w.__cls = 0; w.__inp = 0;
    new PerformanceObserver((l) => { for (const e of l.getEntries()) w.__lcp = e.startTime; }).observe({ type: "largest-contentful-paint", buffered: true });
    new PerformanceObserver((l) => { for (const e of l.getEntries() as unknown as { value: number; hadRecentInput: boolean }[]) if (!e.hadRecentInput) w.__cls += e.value; }).observe({ type: "layout-shift", buffered: true });
    new PerformanceObserver((l) => { for (const e of l.getEntries() as unknown as { duration: number; interactionId?: number }[]) if (e.interactionId) w.__inp = Math.max(w.__inp, e.duration); }).observe({ type: "event", buffered: true, durationThreshold: 16 } as PerformanceObserverInit);
  });
  await page.goto(base + p, { waitUntil: "load" });
  await page.waitForTimeout(3000); // let hydration finish before interacting
  const input = page.locator("input[data-calc-input]").first();
  if (await input.count()) {
    await input.focus();
    await input.press("End");
    await input.pressSequentially("50", { delay: 120 });
    await page.waitForTimeout(800);
  }
  const m = await page.evaluate(() => {
    const w = window as unknown as { __lcp: number; __cls: number; __inp: number };
    return { __lcp: w.__lcp, __cls: w.__cls, __inp: w.__inp };
  });
  rows.push(`${p.padEnd(45)} LCP ${(m.__lcp / 1000).toFixed(2)}s  CLS ${m.__cls.toFixed(3)}  ${m.__inp ? `slowest interaction ${Math.round(m.__inp)}ms` : "no interaction measured"}`);
  await ctx.close();
}
await browser.close();
console.log("LAB RESULTS (mobile, 4x CPU, throttled network) — not field data:\n" + rows.join("\n"));
