import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { alexaConfig } from "@/lib/alexa/oauth";
import { AlexaVerificationError, verifyAlexaRequest } from "@/lib/alexa/verify";
import { handleAlexa, type AlexaEnvelope } from "@/lib/alexa/skill";

/**
 * Alexa custom skill endpoint. Every request is verified (Amazon certificate chain,
 * signature over the raw body, timestamp, skill id) before anything else happens.
 * The service role is used only after the linked member is resolved; every action then
 * goes through a database function that checks that member's permissions.
 */
export async function POST(request: NextRequest) {
  const cfg = alexaConfig();
  if (!cfg) return NextResponse.json({ error: "Alexa isn't configured on this server" }, { status: 503 });
  const raw = await request.text();
  if (raw.length > 64_000) return new NextResponse("Too large", { status: 413 });
  try {
    await verifyAlexaRequest(raw, { certUrl: request.headers.get("signaturecertchainurl"), signature256: request.headers.get("signature-256") });
  } catch (e) {
    if (e instanceof AlexaVerificationError) return NextResponse.json({ error: "verification failed" }, { status: 400 });
    throw e;
  }
  const env = JSON.parse(raw) as AlexaEnvelope;
  const appId = env.context?.System?.application?.applicationId ?? env.session?.application?.applicationId;
  if (appId !== cfg.skillId) return NextResponse.json({ error: "wrong skill" }, { status: 400 });
  return NextResponse.json(await handleAlexa(env, createAdminClient()));
}
