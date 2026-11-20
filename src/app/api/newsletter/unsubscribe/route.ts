import { NextResponse } from "next/server";
import { systemClient } from "@/lib/supabase/system";
import { sha256Hex } from "@/lib/security/request";
import { env } from "@/lib/env";

/**
 * RFC 8058 one-click unsubscribe target for the List-Unsubscribe header.
 * POST (from mail clients) unsubscribes immediately. GET redirects to the
 * human-friendly page, which asks for an explicit click (protects against
 * link scanners).
 */
const TOKEN = /^[A-Za-z0-9_-]{43}$/;

export async function POST(req: Request) {
  const token = new URL(req.url).searchParams.get("token") ?? "";
  if (!TOKEN.test(token)) return new NextResponse("Invalid link", { status: 400 });
  const { data, error } = await systemClient().rpc("system_newsletter_unsubscribe_token", { p_token_hash: sha256Hex(token) });
  if (error) return new NextResponse("Temporarily unavailable", { status: 503 });
  return new NextResponse(data === "invalid" ? "Invalid link" : "Unsubscribed", { status: data === "invalid" ? 400 : 200, headers: { "Cache-Control": "no-store" } });
}

export async function GET(req: Request) {
  const token = new URL(req.url).searchParams.get("token") ?? "";
  const target = new URL("/unsubscribe", env().NEXT_PUBLIC_SITE_URL);
  if (TOKEN.test(token)) target.searchParams.set("token", token);
  return NextResponse.redirect(target, 303);
}
