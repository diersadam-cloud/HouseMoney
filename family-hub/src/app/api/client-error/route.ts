import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getContext } from "@/lib/session";
import { sameOrigin } from "@/lib/security/request";
import { rateLimit } from "@/lib/security/rate-limit";
import { recordError } from "@/lib/system/errors";

const body = z.object({ message: z.string().min(1).max(1000), stack: z.string().max(4000).optional(), path: z.string().max(300).optional(), kind: z.enum(["error", "unhandledrejection"]).default("error") });

/** Browser/tablet errors (signed-in people and paired displays only), for the admin dashboard. */
export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) return new NextResponse("Forbidden", { status: 403 });
  const ctx = await getContext();
  if (!ctx) return new NextResponse(null, { status: 204 });
  if (!rateLimit(`client-error:${ctx.deviceId ?? ctx.userId}`, 20, 10 * 60_000).ok) return new NextResponse(null, { status: 204 });
  const v = body.safeParse(await request.json().catch(() => null));
  if (!v.success) return new NextResponse(null, { status: 400 });
  await recordError("client", { message: v.data.message, stack: v.data.stack }, { path: v.data.path, householdId: ctx.household.id, detail: { kind: v.data.kind, device: ctx.deviceId, userAgent: (request.headers.get("user-agent") ?? "").slice(0, 200) } });
  return new NextResponse(null, { status: 204 });
}
