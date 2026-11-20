import { NextResponse } from "next/server";
import { getStaffContext } from "@/modules/staff/session";

/** Exportable campaign record: terms, creative versions, placements, aggregate delivery. */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const s = await getStaffContext();
  if (s.state !== "ready" || !s.permissions.has("sponsors.view") || !/^[0-9a-f-]{36}$/.test(id)) return new NextResponse("Forbidden", { status: 403 });
  const db = s.supabase;
  const { data: c } = await db.from("campaigns").select("*").eq("id", id).maybeSingle();
  if (!c) return new NextResponse("Not found", { status: 404 });
  const [{ data: sp }, { data: cr }, { data: pl }, { data: docs }] = await Promise.all([
    db.from("sponsors").select("legal_name, display_name, verification_status, verified_at, verification_notes, nmls_id").eq("id", c.sponsor_id).single(),
    db.from("creative_revisions").select("*").eq("campaign_id", id).order("version"),
    db.from("placements").select("*").eq("campaign_id", id),
    db.from("campaign_documents").select("kind, file_name, uploaded_at").eq("campaign_id", id),
  ]);
  const { data: stats } = await db.from("aggregate_analytics").select("day, metric, dimension, count").in("dimension", (pl ?? []).map((p) => p.id)).order("day");
  const esc = (v: unknown) => {
    const t = v === null || v === undefined ? "" : typeof v === "object" ? JSON.stringify(v) : String(v);
    return `"${(/^[=+\-@]/.test(t) ? `'${t}` : t).replace(/"/g, '""')}"`;
  };
  const rows: unknown[][] = [["section", "field", "value"]];
  const add = (section: string, obj: Record<string, unknown>) => Object.entries(obj).forEach(([k, v]) => rows.push([section, k, v]));
  add("campaign", c);
  if (sp) add("sponsor", sp);
  cr?.forEach((x) => add(`creative_v${x.version}`, x));
  pl?.forEach((p) => add(`placement_${p.slot_key}`, p));
  docs?.forEach((d, i) => add(`document_${i + 1}`, d));
  stats?.forEach((st) => rows.push(["delivery", `${st.day} ${st.metric} ${st.dimension}`, st.count]));
  const csv = rows.map((r) => r.map(esc).join(",")).join("\r\n");
  return new NextResponse(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="campaign-${id}.csv"`, "Cache-Control": "private, no-store" } });
}
