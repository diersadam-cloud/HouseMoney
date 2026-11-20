"use client";
import { useEffect } from "react";
import { track } from "@/lib/measure";

/**
 * Campaign attribution: reads an allowlisted campaign id from `?hm=` or
 * `?utm_campaign=` once, reports it (the server re-checks the allowlist),
 * and removes campaign parameters from the address bar. No other query data is sent.
 */
export function Measurement() {
  useEffect(() => {
    const url = new URL(window.location.href);
    const id = url.searchParams.get("hm") ?? url.searchParams.get("utm_campaign");
    if (id && /^[a-z0-9-]{2,40}$/.test(id)) track("campaign_arrival", id);
    let changed = false;
    for (const p of ["hm", "utm_campaign", "utm_source", "utm_medium", "utm_content", "utm_term"]) {
      if (url.searchParams.has(p)) {
        url.searchParams.delete(p);
        changed = true;
      }
    }
    if (changed) window.history.replaceState(window.history.state, "", url.pathname + (url.search || "") + url.hash);
  }, []);
  return null;
}

export function TrackView({ dimension }: { dimension: string }) {
  useEffect(() => track("content_view", dimension), [dimension]);
  return null;
}
