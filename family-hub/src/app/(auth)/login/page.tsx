import Link from "next/link";
import { AuthForm } from "@/components/auth/auth-form";
import { signIn } from "@/modules/auth/actions";
import { Alert } from "@/components/ui/badge";

export const metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const { next, error } = await searchParams;
  return (
    <>
      <h1 className="mb-2 text-4xl">Welcome home</h1>
      <p className="mb-8 text-muted">Sign in to your household.</p>
      {error === "confirm" && <Alert tone="warning" className="mb-5">That confirmation link is invalid or expired.</Alert>}
      <AuthForm action={signIn} mode="signin" next={next} />
      <div className="mt-8 space-y-3 text-sm text-muted">
        <p>Forgot your password? Ask a household admin to set a new one (Family → Reset password).</p>
        <p>New here? <Link className="font-semibold text-accent underline underline-offset-4" href={`/signup${next ? `?next=${encodeURIComponent(next)}` : ""}`}>Create an account</Link></p>
        <p>Setting up a wall display? <Link className="font-semibold text-accent underline underline-offset-4" href="/pair">Pair this screen</Link></p>
      </div>
    </>
  );
}
