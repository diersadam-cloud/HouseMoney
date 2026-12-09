/**
 * Renders PWA/iOS icons and splash screens from public/icon.svg with the local Chromium.
 * Run after changing the icon: `node scripts/generate-pwa-assets.mjs`. Outputs are committed.
 */
import { chromium } from "@playwright/test";
import { mkdirSync, readFileSync } from "node:fs";

const svg = readFileSync(new URL("../public/icon.svg", import.meta.url), "utf8");
const out = new URL("../public/pwa/", import.meta.url).pathname;
mkdirSync(out, { recursive: true });
const BG = "#f7f3ea", ACCENT = "#5f7254";

// iPhone portrait sizes (CSS width x height at device pixel ratio) for apple-touch-startup-image.
export const SPLASH = [
  [320, 568, 2], [375, 667, 2], [414, 896, 2], [375, 812, 3], [414, 896, 3], [390, 844, 3], [428, 926, 3], [393, 852, 3], [430, 932, 3], [402, 874, 3], [440, 956, 3],
  // iPads (portrait) for anyone adding it to an iPad home screen.
  [768, 1024, 2], [820, 1180, 2], [834, 1194, 2], [1024, 1366, 2],
];

const browser = await chromium.launch();
const page = await browser.newPage();
async function shot(file, w, h, html, scale = 1) {
  await page.setViewportSize({ width: w, height: h });
  await page.setContent(`<html><body style="margin:0;width:${w}px;height:${h}px;overflow:hidden">${html}</body></html>`);
  await page.screenshot({ path: out + file, clip: { x: 0, y: 0, width: w, height: h }, scale: scale === 1 ? "css" : "device" });
}
const icon = (size, pad = 0, bg = "transparent") => `<div style="width:${size}px;height:${size}px;display:flex;align-items:center;justify-content:center;background:${bg}"><div style="width:${size - pad * 2}px;height:${size - pad * 2}px">${svg.replace("<svg", `<svg width="100%" height="100%"`)}</div></div>`;
for (const s of [192, 512]) await shot(`icon-${s}.png`, s, s, icon(s));
await shot("maskable-512.png", 512, 512, icon(512, 80, ACCENT)); // safe zone for Android's masks
await shot("apple-touch-icon.png", 180, 180, icon(180, 0, BG)); // iOS adds its own rounded corners; no transparency
for (const [w, h, dpr] of SPLASH) {
  const p = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: dpr });
  await p.setContent(`<html><body style="margin:0;width:${w}px;height:${h}px;background:${BG};display:flex;flex-direction:column;align-items:center;justify-content:center;gap:20px;font-family:Georgia,serif;color:#2b2925">
    <div style="width:${Math.round(w * 0.28)}px;height:${Math.round(w * 0.28)}px">${svg.replace("<svg", `<svg width="100%" height="100%"`)}</div>
    <div style="font-size:${Math.round(w * 0.075)}px">Family Hub</div></body></html>`);
  await p.screenshot({ path: `${out}splash-${w * dpr}x${h * dpr}.png` });
  await p.close();
}
// Android app launcher icons (legacy, round and adaptive foreground) and splash.
const res = new URL("../android/app/src/main/res/", import.meta.url).pathname;
const { existsSync } = await import("node:fs");
if (existsSync(res)) {
  const dens = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
  for (const [d, k] of Object.entries(dens)) {
    const legacy = Math.round(48 * k), fg = Math.round(108 * k);
    const pg = await browser.newPage({ viewport: { width: fg, height: fg } });
    const draw = async (file, size, html) => { await pg.setViewportSize({ width: size, height: size }); await pg.setContent(`<html><body style="margin:0">${html}</body></html>`); await pg.screenshot({ path: `${res}mipmap-${d}/${file}`, omitBackground: true, clip: { x: 0, y: 0, width: size, height: size } }); };
    await draw("ic_launcher.png", legacy, icon(legacy));
    await draw("ic_launcher_round.png", legacy, `<div style="width:${legacy}px;height:${legacy}px;border-radius:50%;overflow:hidden;background:${ACCENT}">${icon(legacy, Math.round(legacy * 0.08), ACCENT)}</div>`);
    await draw("ic_launcher_foreground.png", fg, `<div style="width:${fg}px;height:${fg}px;display:flex;align-items:center;justify-content:center"><div style="width:${Math.round(fg * 0.62)}px;height:${Math.round(fg * 0.62)}px">${svg.replace("<svg", `<svg width="100%" height="100%"`)}</div></div>`);
    await pg.close();
  }
  console.log("Wrote Android launcher icons");
}
await browser.close();
console.log(`Wrote icons and ${SPLASH.length} splash screens to public/pwa/`);
