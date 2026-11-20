"use client";
import { useActionState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/alert";
import type { TokenResult } from "@/modules/subscriptions/actions";

const MESSAGES: Record<TokenResult, { tone: "success" | "warning" | "error" | "info"; title: string; body: string }> = {
  confirmed: { tone: "success", title: "You're subscribed", body: "Thanks for confirming. Every email includes a link to unsubscribe whenever you like." },
  already_confirmed: { tone: "info", title: "Already confirmed", body: "This subscription was already confirmed. Nothing else to do." },
  expired: { tone: "warning", title: "This link has expired", body: "Confirmation links last 48 hours. Sign up again and we'll send a fresh one." },
  invalid: { tone: "warning", title: "This link isn't valid anymore", body: "It may have been replaced by a newer email, already used, or cancelled by an unsubscribe. Sign up again if you'd like the newsletter." },
  unsubscribed: { tone: "success", title: "You're unsubscribed", body: "You won't receive the House Money newsletter at this address. We've added it to our do-not-email list." },
  already_unsubscribed: { tone: "info", title: "Already unsubscribed", body: "This address is already unsubscribed and on our do-not-email list." },
  error: { tone: "error", title: "Something went wrong", body: "We couldn't complete that just now, and nothing was changed. Please try again in a few minutes." },
};

export function TokenAction({ token, action, label, variant = "primary" }: { token: string; action: (prev: TokenResult | null, fd: FormData) => Promise<TokenResult>; label: string; variant?: "primary" | "danger" }) {
  const [result, formAction, pending] = useActionState<TokenResult | null, FormData>(action, null);
  if (result) {
    const m = MESSAGES[result];
    return (
      <div className="space-y-4">
        <Alert tone={m.tone} title={m.title} role={m.tone === "error" ? "alert" : "status"}>{m.body}</Alert>
        {(result === "expired" || result === "invalid") && <Link href="/#newsletter" className="font-semibold text-teal-dark underline">Sign up again</Link>}
        {result === "error" && <Button type="button" variant="secondary" onClick={() => location.reload()}>Try again</Button>}
      </div>
    );
  }
  return (
    <form action={formAction}>
      <input type="hidden" name="token" value={token} />
      <Button type="submit" variant={variant} size="lg" disabled={pending}>{pending ? "Working…" : label}</Button>
    </form>
  );
}
