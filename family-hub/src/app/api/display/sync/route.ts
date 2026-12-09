import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { sameOrigin } from "@/lib/security/request";
import { getContext } from "@/lib/session";
import { createUserClient } from "@/lib/supabase/server";

const action = z.discriminatedUnion("kind", [
  z.object({ id: z.string().min(8).max(80), kind: z.literal("chore_done"), choreId: z.uuid(), memberId: z.uuid().nullable().default(null), date: z.iso.date() }),
  z.object({ id: z.string().min(8).max(80), kind: z.literal("routine_step"), stepId: z.uuid(), checked: z.boolean(), date: z.iso.date() }),
  z.object({ id: z.string().min(8).max(80), kind: z.literal("list_done"), itemId: z.uuid() }),
]);

/**
 * Replays actions a display took while offline. Each action id is claimed once per device
 * (device_sync_log), so replaying the same queue again changes nothing.
 */
export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) return new NextResponse("Forbidden", { status: 403 });
  const ctx = await getContext();
  if (!ctx?.isDevice) return NextResponse.json({ error: "Only displays sync offline actions" }, { status: 401 });
  const body = z.object({ actions: z.array(z.unknown()).max(200) }).safeParse(await request.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  const supabase = await createUserClient();
  const results: { id: string; status: "done" | "duplicate" | "skipped" | "invalid"; detail?: string }[] = [];
  for (const raw of body.data.actions) {
    const p = action.safeParse(raw);
    if (!p.success) { results.push({ id: String((raw as { id?: unknown })?.id ?? "?"), status: "invalid" }); continue; }
    const a = p.data;
    const { data: fresh, error: claimErr } = await supabase.rpc("claim_sync_action", { p_client_action_id: a.id, p_kind: a.kind });
    if (claimErr) { results.push({ id: a.id, status: "skipped", detail: claimErr.message }); continue; }
    if (!fresh) { results.push({ id: a.id, status: "duplicate" }); continue; }
    let detail = "ok";
    if (a.kind === "chore_done") {
      const { error } = await supabase.rpc("complete_chore", { p_chore_id: a.choreId, p_date: a.date, p_member_id: a.memberId ?? undefined });
      detail = error ? (/Already done/.test(error.message) ? "already done" : error.message) : "ok";
    } else if (a.kind === "routine_step") {
      if (a.date !== new Intl.DateTimeFormat("sv-SE", { timeZone: ctx.household.timezone }).format(new Date())) detail = "only today's routines can be ticked";
      else {
        const { error } = await supabase.rpc("check_routine_step", { p_step_id: a.stepId, p_checked: a.checked });
        detail = error?.message ?? "ok";
      }
    } else {
      const { error } = await supabase.from("list_items").update({ done_at: new Date().toISOString() }).eq("id", a.itemId).is("done_at", null);
      detail = error?.message ?? "ok";
    }
    await supabase.rpc("finish_sync_action", { p_client_action_id: a.id, p_result: detail });
    results.push({ id: a.id, status: detail === "ok" || detail === "already done" ? "done" : "skipped", detail });
  }
  return NextResponse.json({ results }, { headers: { "cache-control": "no-store" } });
}
