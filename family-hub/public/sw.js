/*
 * Family Hub service worker. Deliberately conservative: household pages contain
 * private data and are never cached. Only immutable build assets and the offline
 * fallback page are cached. Navigations go to the network; when it is unreachable
 * the offline page is shown. A display that is already open keeps its last render.
 */
const VERSION = "fh-v4";
const OFFLINE = "/offline.html";
// Displays get a working offline screen built from their saved snapshot instead.
const OFFLINE_DISPLAY = "/offline-display.html";

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(VERSION).then((c) => c.addAll([OFFLINE, OFFLINE_DISPLAY, "/offline-display.js", "/icon.svg"])).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (req.mode === "navigate") {
    event.respondWith(fetch(req).catch(() => caches.match(url.pathname.startsWith("/display") ? OFFLINE_DISPLAY : OFFLINE)));
    return;
  }
  if (url.pathname === "/offline-display.js") {
    event.respondWith(fetch(req).then((res) => { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(req, copy)); return res; }).catch(() => caches.match(req)));
    return;
  }
  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/fonts/")) {
    event.respondWith(caches.open(VERSION).then(async (c) => {
      const hit = await c.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok) c.put(req, res.clone());
      return res;
    }));
  }
});
