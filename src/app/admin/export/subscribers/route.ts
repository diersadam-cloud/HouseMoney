import { NextResponse } from "next/server";
import { getStaffContext } from "@/modules/staff/session";

/** Authorized export including consent and suppression state. The SQL function re-checks permission and writes an audit event. */
export async function GET() {
  const ctx = await getStaffContext();
  if (ctx.state !== "ready" || !ctx.permissions.has("subscribers.view")) return new NextResponse("Forbidden", { status: 403 });
  const { data, error } = await ctx.supabase.rpc("subscribers_export");
  if (error) return new NextResponse("Export failed", { status: 500 });
  const cols = ["email", "status", "consent_version", "source", "requested_at", "confirmed_at", "unsubscribed_at", "suppressed", "suppression_reason"] as const;
  const esc = (v: unknown) => {
    const s = v === null || v === undefined ? "" : String(v);
    const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s; // neutralize spreadsheet formulas
    return `"${safe.replace(/"/g, '""')}"`;
  };
  const csv = [cols.join(","), ...(data ?? []).map((r) => cols.map((c) => esc(r[c])).join(","))].join("\r\n");
  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="house-money-subscribers-${new Date().toISOString().slice(0, 10)}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
