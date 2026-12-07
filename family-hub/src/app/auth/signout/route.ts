import { NextResponse, type NextRequest } from "next/server";
import { createUserClient, PROFILE_COOKIE } from "@/lib/supabase/server";
import { cookies } from "next/headers";

export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  if (origin && origin !== request.nextUrl.origin) return new NextResponse("Forbidden", { status: 403 });
  const supabase = await createUserClient();
  await supabase.auth.signOut();
  (await cookies()).delete(PROFILE_COOKIE);
  return NextResponse.redirect(new URL("/login", request.nextUrl.origin), 303);
}
