import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto max-w-xl px-4 py-24 text-center">
      <h1 className="text-3xl font-semibold">Page not found</h1>
      <p className="mt-3 text-muted"><Link href="/" className="text-teal-dark underline">Go to the House Money homepage</Link></p>
    </main>
  );
}
