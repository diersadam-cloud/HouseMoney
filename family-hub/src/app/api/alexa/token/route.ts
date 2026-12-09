import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { alexaConfig, clientAuthOk, exchangeCode, OAuthError, refreshTokens } from "@/lib/alexa/oauth";
import { rateLimit } from "@/lib/security/rate-limit";
import { clientIp } from "@/lib/security/request";

/** OAuth 2.0 token endpoint for Alexa account linking (authorization code + refresh token grants). */
export async function POST(request: NextRequest) {
  const cfg = alexaConfig();
  const err = (code: string, status = 400) => NextResponse.json({ error: code }, { status, headers: { "cache-control": "no-store" } });
  if (!cfg) return err("temporarily_unavailable", 503);
  if (!rateLimit(`alexa-token:${await clientIp()}`, 60, 60_000).ok) return err("slow_down", 429);
  const form = new URLSearchParams(await request.text());
  let id = form.get("client_id"), secret = form.get("client_secret");
  const basic = request.headers.get("authorization");
  if (basic?.startsWith("Basic ")) {
    const [u, p] = Buffer.from(basic.slice(6), "base64").toString().split(":");
    id = decodeURIComponent(u ?? ""); secret = decodeURIComponent(p ?? "");
  }
  if (!clientAuthOk(cfg, id, secret)) return err("invalid_client", 401);
  const admin = createAdminClient();
  try {
    const grant = form.get("grant_type");
    const tokens = grant === "authorization_code"
      ? await exchangeCode(admin, form.get("code") ?? "", form.get("redirect_uri") ?? "")
      : grant === "refresh_token"
        ? await refreshTokens(admin, form.get("refresh_token") ?? "")
        : (() => { throw new OAuthError("unsupported_grant_type", "unsupported grant"); })();
    return NextResponse.json(tokens, { headers: { "cache-control": "no-store", pragma: "no-cache" } });
  } catch (e) {
    if (e instanceof OAuthError) return err(e.code);
    throw e;
  }
}
