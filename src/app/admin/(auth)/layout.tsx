import Link from "next/link";
import { Wordmark } from "@/components/site/logo";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-4 py-12">
      <Link href="/" className="mb-8 self-start" aria-label="House Money home"><Wordmark /></Link>
      <div className="rounded-2xl border border-line bg-white p-6 shadow-card sm:p-8">{children}</div>
      <p className="mt-6 text-center text-xs text-muted">Staff access only. Activity is recorded.</p>
    </main>
  );
}
