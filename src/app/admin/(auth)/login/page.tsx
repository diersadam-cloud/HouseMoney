import Link from "next/link";
import { redirect } from "next/navigation";
import { LoginForm } from "@/components/admin/auth-forms";
import { Alert } from "@/components/ui/alert";
import { getStaffContext } from "@/modules/staff/session";

export const metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string; signed_out?: string }> }) {
  const sp = await searchParams;
  const ctx = await getStaffContext();
  if (ctx.state === "ready") redirect("/admin");
  if (ctx.state === "needs_mfa") redirect("/admin/mfa");
  return (
    <>
      <h1 className="text-2xl font-semibold">Staff sign in</h1>
      <div className="mt-5 space-y-4">
        {sp.error === "no_access" && <Alert tone="warning">This account doesn&apos;t have active staff access.</Alert>}
        {sp.error === "link" && <Alert tone="warning">That link is invalid or has expired. Ask the site owner for a new one, or reset your password.</Alert>}
        {sp.signed_out && <Alert tone="success" role="status">You&apos;re signed out.</Alert>}
        <LoginForm />
        <p className="text-sm"><Link href="/admin/login/forgot" className="text-teal-dark underline">Forgot your password?</Link></p>
      </div>
    </>
  );
}
