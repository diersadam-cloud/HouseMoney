import { NextResponse, type NextRequest } from "next/server";
import { createUserClient } from "@/lib/supabase/server";

export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  if (origin && origin !== request.nextUrl.origin) return new NextResponse("Forbidden", { status: 403 });
  const body = (await request.json().catch(() => ({}))) as { version?: string };
  const supabase = await createUserClient();
  const { data, error } = await supabase.rpc("device_heartbeat", { p_app_version: String(body.version ?? "").slice(0, 40), p_user_agent: (request.headers.get("user-agent") ?? "").slice(0, 400) });
  if (error || !data?.[0]) return NextResponse.json({ ok: false, paired: false }, { status: 401 });
  const row = data[0];
  return NextResponse.json({ ok: true, paired: !row.revoked, refreshRequestedAt: row.refresh_requested_at, serverTime: new Date().toISOString() }, { headers: { "Cache-Control": "no-store" } });
}
