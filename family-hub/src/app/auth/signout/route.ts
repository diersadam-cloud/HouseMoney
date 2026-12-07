import { sameOrigin } from "@/lib/security/request";
import { NextResponse, type NextRequest } from "next/server";
import { createUserClient, PROFILE_COOKIE } from "@/lib/supabase/server";
import { cookies } from "next/headers";

export async function POST(request: NextRequest) {
  if (!sameOrigin(request)) return new NextResponse("Forbidden", { status: 403 });
  const supabase = await createUserClient();
  await supabase.auth.signOut();
  (await cookies()).delete(PROFILE_COOKIE);
  return NextResponse.redirect(new URL("/login", request.nextUrl.origin), 303);
}
