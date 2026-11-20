"use client";
/**
 * Privacy-first aggregate measurement (client side).
 * - Sends only {metric, dimension} — never inputs, results, URLs, or identifiers.
 * - Disabled when the browser signals Global Privacy Control or Do Not Track.
 * - Per-tab deduplication with sessionStorage (cleared when the tab closes).
 */
export type Metric =
  | "content_view"
  | "calculator_started"
  | "calculator_completed"
  | "placement_rendered"
  | "placement_clicked"
  | "campaign_arrival";

function optedOut(): boolean {
  const nav = navigator as Navigator & { globalPrivacyControl?: boolean; doNotTrack?: string | null };
  return nav.globalPrivacyControl === true || nav.doNotTrack === "1";
}

export function track(metric: Metric, dimension: string, opts: { dedupe?: boolean } = { dedupe: true }) {
  try {
    if (typeof window === "undefined" || optedOut()) return;
    const key = `hm:m:${metric}:${dimension}`;
    if (opts.dedupe !== false) {
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, "1");
    }
    const body = JSON.stringify({ metric, dimension });
    const blob = new Blob([body], { type: "application/json" });
    if (!navigator.sendBeacon?.("/api/metrics", blob)) {
      void fetch("/api/metrics", { method: "POST", body, headers: { "content-type": "application/json" }, keepalive: true });
    }
  } catch {
    /* measurement must never break the page */
  }
}
