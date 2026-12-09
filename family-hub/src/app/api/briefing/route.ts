import { NextResponse } from "next/server";
import { getContext } from "@/lib/session";
import { loadBriefing } from "@/lib/briefing/load";

/** Today's briefing for the signed-in person or display, built from data they can see. */
export async function GET() {
  const ctx = await getContext();
  if (!ctx) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  return NextResponse.json(await loadBriefing(ctx), { headers: { "cache-control": "no-store" } });
}
