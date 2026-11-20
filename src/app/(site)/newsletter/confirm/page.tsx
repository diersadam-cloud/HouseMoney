import type { Metadata } from "next";
import { TokenAction } from "@/components/forms/token-action";
import { confirmSubscription } from "@/modules/subscriptions/actions";
import { Alert } from "@/components/ui/alert";

export const metadata: Metadata = { title: "Confirm your subscription", robots: { index: false, follow: false }, referrer: "no-referrer" };

/**
 * GET shows a button; the POST performs confirmation. This prevents email
 * security scanners that prefetch links from confirming on someone's behalf.
 */
export default async function ConfirmPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  const valid = typeof token === "string" && /^[A-Za-z0-9_-]{43}$/.test(token);
  return (
    <div className="mx-auto max-w-xl px-4 py-16 sm:px-6">
      <h1 className="text-4xl font-semibold">Confirm your subscription</h1>
      <div className="mt-6">
        {valid ? (
          <>
            <p className="mb-6 text-lg text-muted">One more click and you&apos;re on the list for the House Money newsletter.</p>
            <TokenAction token={token} action={confirmSubscription} label="Yes, subscribe me" />
          </>
        ) : (
          <Alert tone="warning" title="This confirmation link is incomplete">Open the link from your email again, or copy the whole link into your browser.</Alert>
        )}
      </div>
    </div>
  );
}
