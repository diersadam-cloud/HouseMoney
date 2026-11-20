import { redirect } from "next/navigation";
import { SetPasswordForm } from "@/components/admin/auth-forms";
import { getStaffContext } from "@/modules/staff/session";

export const metadata = { title: "Choose a password" };

export default async function SetPasswordPage() {
  const ctx = await getStaffContext();
  if (ctx.state === "anonymous") redirect("/admin/login");
  if (ctx.state === "not_staff") redirect("/admin/login?error=no_access");
  if (ctx.state === "needs_mfa") {
    // Accounts with an enrolled authenticator must verify it before changing the password.
    const { data } = await ctx.supabase.auth.mfa.listFactors();
    if ((data?.totp ?? []).some((f) => f.status === "verified")) redirect("/admin/mfa?next=/admin/set-password");
  }
  return (
    <>
      <h1 className="text-2xl font-semibold">Choose a password</h1>
      <div className="mt-5"><SetPasswordForm /></div>
    </>
  );
}
