import { sameOrigin } from "@/lib/security/request";
import { NextResponse, type NextRequest } from "next/server";
import { createUserClient } from "@/lib/supabase/server";
import { resolvePolicy } from "@/lib/devices/policy";

/**
 * Display heartbeat. The device reports its state (battery, volume, capabilities…);
 * the server answers with the effective policy and any pending commands.
 */
export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) return new NextResponse("Forbidden", { status: 403 });
  const body = (await request.json().catch(() => ({}))) as { version?: string; state?: Record<string, unknown> };
  const state: Record<string, unknown> = { ...(body.state && typeof body.state === "object" ? body.state : {}), appVersion: String(body.state?.appVersion ?? body.version ?? "").slice(0, 40), userAgent: (request.headers.get("user-agent") ?? "").slice(0, 400) };
  const supabase = await createUserClient();
  const { data, error } = await supabase.rpc("device_report", { p_state: state as never });
  if (error || !data?.[0]) return NextResponse.json({ ok: false, paired: false }, { status: 401 });
  const row = data[0];
  const policy = row.policy as { household?: unknown; device?: unknown };
  const { data: commands } = row.revoked ? { data: [] } : await supabase.from("device_commands")
    .select("id,kind,payload,created_at,expires_at").eq("device_id", row.device_id).eq("status", "pending").gt("expires_at", new Date().toISOString()).order("created_at").limit(20);
  const effective = resolvePolicy(policy?.household, policy?.device);
  if (!row.revoked) {
    const pref = effective.audio.preferredOutput?.toLowerCase();
    const out = String(state.audioOutput ?? "").toLowerCase();
    // Only a device that reports its audio output (the Android app) can be checked.
    if (state.audioOutput !== undefined && state.audioOutput !== null) await supabase.rpc("device_report_audio", { p_mismatch: Boolean(pref && !out.includes(pref)) });
  }
  const { data: deliveries } = row.revoked ? { data: [] } : await supabase.from("announcement_deliveries")
    .select("id,status,announcement_id, announcements(text,priority,voice,rate,chime,volume,expires_at)").eq("device_id", row.device_id).in("status", ["queued", "delivered"]).limit(20);
  return NextResponse.json({
    ok: true, paired: !row.revoked, refreshRequestedAt: row.refresh_requested_at, serverTime: new Date().toISOString(),
    deviceId: row.device_id, policy: effective, commands: commands ?? [], announcements: deliveries ?? [],
  }, { headers: { "Cache-Control": "no-store" } });
}
