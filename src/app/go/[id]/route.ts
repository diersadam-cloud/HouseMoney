import { NextResponse } from "next/server";
import { systemClient } from "@/lib/supabase/system";
import { clientIpFrom, ipKey, looksAutomated } from "@/lib/security/request";
import { rateLimit } from "@/lib/security/rate-limit";
import { env } from "@/lib/env";

/**
 * Sponsored link redirect. The destination is the approved creative URL from
 * the database — never taken from the request — so this cannot be used as an
 * open redirect. Counts an aggregate click unless the request looks automated
 * or carries a GPC/DNT signal.
 */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const fallback = new URL("/disclosures", env().NEXT_PUBLIC_SITE_URL);
  if (!/^[0-9a-f-]{36}$/.test(id)) return NextResponse.redirect(fallback, 302);
  const { data: destination } = await systemClient().rpc("system_placement_destination", { p_placement_id: id });
  if (typeof destination !== "string" || !destination.startsWith("https://")) return NextResponse.redirect(fallback, 302);
  const automated = looksAutomated(req.headers.get("user-agent")) || req.headers.get("sec-gpc") === "1" || req.headers.get("dnt") === "1";
  if (!automated && (await rateLimit(`click:${ipKey(clientIpFrom(req.headers), "click")}:${id}`, 5, 3600))) {
    await systemClient().rpc("system_record_metric", { p_metric: "placement_clicked", p_dimension: id });
  }
  const res = NextResponse.redirect(destination, 302);
  res.headers.set("Cache-Control", "no-store");
  res.headers.set("X-Robots-Tag", "noindex, nofollow");
  return res;
}
