import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";

/** Liveness + database reachability. Reveals no configuration or data. */
export async function GET() {
  const started = Date.now();
  try {
    const { error } = await createAdminClient().from("households").select("id", { head: true, count: "exact" }).limit(1);
    if (error) throw error;
    return NextResponse.json({ status: "ok", database: "ok", latencyMs: Date.now() - started }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ status: "degraded", database: "unreachable" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
