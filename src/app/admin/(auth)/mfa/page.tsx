import { redirect } from "next/navigation";
import { MfaForm } from "@/components/admin/auth-forms";
import { getStaffContext } from "@/modules/staff/session";
import { signOut } from "@/modules/staff/auth-actions";

export const metadata = { title: "Verify" };

/** Only the screens needed to finish authentication are reachable before MFA. */
export default async function MfaPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  const ctx = await getStaffContext();
  if (ctx.state === "anonymous") redirect("/admin/login");
  if (ctx.state === "not_staff") redirect("/admin/login?error=no_access");
  if (ctx.state === "ready" && next !== "/admin/set-password") redirect("/admin");
  const { data } = await ctx.supabase.auth.mfa.listFactors();
  const enrolled = (data?.totp ?? []).some((f) => f.status === "verified");
  return (
    <>
      <h1 className="text-2xl font-semibold">{enrolled ? "Two-step verification" : "Set up two-step verification"}</h1>
      <div className="mt-5"><MfaForm enrolled={enrolled} next={next} /></div>
      <form action={signOut} className="mt-6"><button type="submit" className="text-sm text-muted underline">Sign out</button></form>
    </>
  );
}
