import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-xl px-4 py-24 text-center sm:px-6">
      <p className="font-display text-7xl font-semibold text-teal-dark">404</p>
      <h1 className="mt-4 text-3xl font-semibold">This page isn&apos;t on the market</h1>
      <p className="mt-3 text-muted">It may have moved, or it was never listed. Try one of these instead:</p>
      <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
        <Link href="/learn" className="inline-flex h-11 items-center justify-center rounded-lg bg-teal px-5 font-semibold text-white">Browse guides</Link>
        <Link href="/tools" className="inline-flex h-11 items-center justify-center rounded-lg border border-navy/25 bg-white px-5 font-semibold text-navy">Open calculators</Link>
      </div>
    </div>
  );
}
