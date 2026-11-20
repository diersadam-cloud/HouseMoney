import { NextResponse } from "next/server";
import { publicClient } from "@/lib/supabase/public";
import { CALCULATION_ENGINE_VERSION } from "@/modules/calculators/engine";

/** Liveness + database reachability. Exposes no configuration or secrets. */
export async function GET() {
  const started = Date.now();
  const { error } = await publicClient().from("content_topics").select("slug").limit(1);
  const ok = !error;
  return NextResponse.json(
    { status: ok ? "ok" : "degraded", database: ok ? "reachable" : "unreachable", engine: CALCULATION_ENGINE_VERSION, latencyMs: Date.now() - started },
    { status: ok ? 200 : 503, headers: { "Cache-Control": "no-store" } },
  );
}
