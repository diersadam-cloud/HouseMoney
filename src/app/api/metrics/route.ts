import { NextResponse } from "next/server";
import { z } from "zod";
import { systemClient } from "@/lib/supabase/system";
import { rateLimit } from "@/lib/security/rate-limit";
import { clientIpFrom, ipKey, isSameOrigin, looksAutomated } from "@/lib/security/request";
import { publicClient } from "@/lib/supabase/public";

/**
 * Aggregate measurement endpoint. Accepts {metric, dimension} only.
 * Rules (see DATA_PRIVACY.md "Measurement definitions"):
 * - same-origin POST with a JSON body <= 512 bytes;
 * - bot-like user agents and Sec-GPC/DNT requests are dropped silently;
 * - per-IP-hash rate limit (120/min);
 * - dimensions must match an allowlist pattern for the metric;
 * - campaign ids must be in the staff-managed allowlist (site_settings).
 * Nothing about the request (IP, UA, URL, referrer) is stored.
 */
const CALCULATORS = ["mortgage-payment", "affordability", "cash-to-close"] as const;
const body = z.discriminatedUnion("metric", [
  z.object({ metric: z.literal("content_view"), dimension: z.string().regex(/^(article|video):[a-z0-9-]{1,120}$/) }),
  z.object({ metric: z.literal("calculator_started"), dimension: z.enum(CALCULATORS) }),
  z.object({ metric: z.literal("calculator_completed"), dimension: z.enum(CALCULATORS) }),
  z.object({ metric: z.literal("placement_rendered"), dimension: z.uuid() }),
  z.object({ metric: z.literal("placement_clicked"), dimension: z.uuid() }),
  z.object({ metric: z.literal("campaign_arrival"), dimension: z.string().regex(/^[a-z0-9-]{2,40}$/) }),
]);

const noContent = () => new NextResponse(null, { status: 204, headers: { "Cache-Control": "no-store" } });

export async function POST(req: Request) {
  if (!isSameOrigin(req)) return new NextResponse(null, { status: 403 });
  if (looksAutomated(req.headers.get("user-agent")) || req.headers.get("sec-gpc") === "1" || req.headers.get("dnt") === "1") return noContent();
  const text = await req.text();
  if (text.length > 512) return new NextResponse(null, { status: 413 });
  let parsed;
  try {
    parsed = body.safeParse(JSON.parse(text));
  } catch {
    return new NextResponse(null, { status: 400 });
  }
  if (!parsed.success) return new NextResponse(null, { status: 400 });
  if (!(await rateLimit(`m:${ipKey(clientIpFrom(req.headers), "metrics")}`, 120, 60))) return new NextResponse(null, { status: 429 });

  const { metric, dimension } = parsed.data;
  if (metric === "campaign_arrival") {
    const { data } = await publicClient().from("site_settings").select("value").eq("key", "attribution.campaign_ids").maybeSingle();
    const allowed = Array.isArray(data?.value) ? (data!.value as unknown[]) : [];
    if (!allowed.includes(dimension)) return noContent();
  }
  await systemClient().rpc("system_record_metric", { p_metric: metric, p_dimension: dimension });
  return noContent();
}
