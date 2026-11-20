import type { Metadata } from "next";
import { TokenAction } from "@/components/forms/token-action";
import { UnsubscribeEmailForm } from "@/components/forms/unsubscribe-email-form";
import { unsubscribeWithToken } from "@/modules/subscriptions/actions";

export const metadata: Metadata = { title: "Unsubscribe", robots: { index: false, follow: false }, referrer: "no-referrer" };

export default async function UnsubscribePage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  const valid = typeof token === "string" && /^[A-Za-z0-9_-]{43}$/.test(token);
  return (
    <div className="mx-auto max-w-xl px-4 py-16 sm:px-6">
      <h1 className="text-4xl font-semibold">Unsubscribe</h1>
      {valid ? (
        <div className="mt-6 space-y-6">
          <p className="text-lg text-muted">Stop receiving the House Money newsletter at the address this link was sent to.</p>
          <TokenAction token={token} action={unsubscribeWithToken} label="Unsubscribe me" variant="danger" />
        </div>
      ) : (
        <div className="mt-6 space-y-6">
          <p className="text-lg text-muted">Enter your email address and we&apos;ll stop sending the newsletter to it right away. You don&apos;t need to sign in.</p>
          <UnsubscribeEmailForm />
          <p className="text-sm text-muted">For privacy, we show the same message whether or not the address was subscribed.</p>
        </div>
      )}
    </div>
  );
}
