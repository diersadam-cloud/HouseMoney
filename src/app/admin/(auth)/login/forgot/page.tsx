import Link from "next/link";
import { RecoveryForm } from "@/components/admin/auth-forms";

export const metadata = { title: "Reset password" };

export default function ForgotPage() {
  return (
    <>
      <h1 className="text-2xl font-semibold">Reset your password</h1>
      <p className="mt-2 text-sm text-muted">You&apos;ll still need your authenticator app. Lost it? Ask the site owner to reset your multi-factor enrollment.</p>
      <div className="mt-5"><RecoveryForm /></div>
      <p className="mt-4 text-sm"><Link href="/admin/login" className="text-teal-dark underline">Back to sign in</Link></p>
    </>
  );
}
