import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { runTick } from "@/lib/jobs/runner";
import { safeEqual } from "@/lib/security/crypto";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

function authorized(req: NextRequest): boolean {
  const header = req.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!token) return false;
  const secrets = [process.env.WORKER_SECRET, process.env.CRON_SECRET].filter((s): s is string => Boolean(s && s.length >= 16));
  return secrets.some((s) => safeEqual(token, s));
}

/**
 * Worker entry point for platforms with HTTP cron (e.g. Vercel Cron sends GET with
 * `Authorization: Bearer $CRON_SECRET`). Self-hosted deployments run `pnpm worker:run`.
 */
async function handle(req: NextRequest) {
  if (!authorized(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  try {
    const result = await runTick(createAdminClient(), { workerId: `http-${Date.now()}`, deadlineMs: 45_000 });
    return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("worker tick failed", (e as Error).message);
    return NextResponse.json({ error: "tick failed" }, { status: 500 });
  }
}
export const GET = handle;
export const POST = handle;
