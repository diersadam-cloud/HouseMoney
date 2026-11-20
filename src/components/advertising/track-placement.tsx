"use client";
import { useEffect } from "react";
import { track } from "@/lib/measure";

/** Counts a placement as "rendered" once per tab. This is NOT a viewable impression. */
export function TrackPlacement({ placementId }: { placementId: string }) {
  useEffect(() => track("placement_rendered", placementId), [placementId]);
  return null;
}
