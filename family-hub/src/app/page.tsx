import { redirect } from "next/navigation";
import { getContext, getUserId } from "@/lib/session";

export default async function Root() {
  if (!(await getUserId())) redirect("/login");
  const ctx = await getContext();
  if (!ctx) redirect("/onboarding");
  if (ctx.isDevice) redirect("/display");
  redirect(ctx.household.onboarding_completed_at || !ctx.can("settings", "manage") ? "/home" : "/onboarding");
}
