import Link from "next/link";
import { AuthForm } from "@/components/auth/auth-form";
import { signUp } from "@/modules/auth/actions";

export const metadata = { title: "Create account" };

export default async function SignupPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  return (
    <>
      <h1 className="mb-2 text-4xl">Create your account</h1>
      <p className="mb-8 text-muted">You&apos;ll set up your household next. Joining someone else&apos;s? Use the invitation link they sent you.</p>
      <AuthForm action={signUp} mode="signup" next={next} />
      <p className="mt-8 text-sm text-muted">Already have an account? <Link className="font-semibold text-accent underline underline-offset-4" href={`/login${next ? `?next=${encodeURIComponent(next)}` : ""}`}>Sign in</Link></p>
    </>
  );
}
