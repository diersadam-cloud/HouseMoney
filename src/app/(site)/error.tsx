"use client";
import Link from "next/link";

export default function Error({ reset, error }: { reset: () => void; error: Error & { digest?: string } }) {
  return (
    <div role="alert" className="mx-auto max-w-xl px-4 py-24 text-center sm:px-6">
      <h1 className="text-3xl font-semibold">Something went wrong on our end</h1>
      <p className="mt-3 text-muted">This page couldn&apos;t load. The calculators keep working even when other parts of the site are having trouble.</p>
      {error.digest && <p className="mt-2 font-mono text-xs text-muted">Reference: {error.digest}</p>}
      <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
        <button type="button" onClick={reset} className="inline-flex h-11 items-center justify-center rounded-lg bg-teal px-5 font-semibold text-white">Try again</button>
        <Link href="/tools" className="inline-flex h-11 items-center justify-center rounded-lg border border-navy/25 bg-white px-5 font-semibold text-navy">Open calculators</Link>
      </div>
    </div>
  );
}
