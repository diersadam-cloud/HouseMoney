"use client";
import { preservingSubmit } from "@/components/forms/use-preserving-submit";
import { useActionState, useId } from "react";
import { Mail } from "lucide-react";
import { requestNewsletter, type FormState } from "@/modules/subscriptions/actions";
import { NEWSLETTER_CONSENT_TEXT } from "@/modules/subscriptions/consent";
import { Button } from "@/components/ui/button";
import { inputClass } from "@/components/ui/field";
import { cn } from "@/lib/utils";

export function NewsletterForm({ token, source, variant, turnstileSiteKey }: { token: string; source: string; variant: "panel" | "inline"; turnstileSiteKey?: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(requestNewsletter, { status: "idle" });
  const id = useId();
  const emailErr = state.fieldErrors?.email;
  const consentErr = state.fieldErrors?.consent;
  const dark = variant === "panel";

  if (state.status === "success") {
    return (
      <div role="status" className={cn("rounded-xl p-5", dark ? "bg-navy-700 text-paper" : "bg-success-50 text-ink")}>
        <p className="font-semibold">Check your inbox</p>
        <p className="mt-1 text-[0.95rem] leading-relaxed">{state.message}</p>
      </div>
    );
  }

  return (
    <form action={action} onSubmit={preservingSubmit(action)} noValidate className="space-y-3" aria-describedby={state.status === "error" ? `${id}-status` : undefined}>
      <input type="hidden" name="t" value={token} />
      <input type="hidden" name="source" value={source} />
      <div aria-hidden className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
        <label>
          Leave this empty
          <input type="text" name="website" tabIndex={-1} autoComplete="off" defaultValue="" />
        </label>
      </div>
      <div className="flex flex-col gap-2 sm:flex-row">
        <div className="min-w-0 flex-1">
          <label htmlFor={`${id}-email`} className={cn("mb-1.5 block text-sm font-semibold", dark ? "text-paper" : "text-navy")}>
            Email address
          </label>
          <input
            id={`${id}-email`}
            name="email"
            type="email"
            autoComplete="email"
            required
            maxLength={254}
            aria-invalid={emailErr ? true : undefined}
            aria-describedby={emailErr ? `${id}-email-err` : undefined}
            className={inputClass}
            placeholder="you@example.com"
          />
          {emailErr && (
            <p id={`${id}-email-err`} className={cn("mt-1 text-sm font-medium", dark ? "text-amber" : "text-danger")}>
              {emailErr}
            </p>
          )}
        </div>
        <Button type="submit" variant={dark ? "amber" : "primary"} disabled={pending} className="sm:mt-[1.6rem]">
          <Mail aria-hidden className="size-4" /> {pending ? "Sending…" : "Subscribe"}
        </Button>
      </div>
      <label className={cn("flex items-start gap-2.5 text-sm leading-snug", dark ? "text-paper/90" : "text-ink")}>
        <input
          type="checkbox"
          name="consent"
          value="yes"
          required
          aria-invalid={consentErr ? true : undefined}
          aria-describedby={consentErr ? `${id}-consent-err` : undefined}
          className="mt-0.5 size-4 shrink-0 accent-teal"
        />
        <span>{NEWSLETTER_CONSENT_TEXT}</span>
      </label>
      {consentErr && (
        <p id={`${id}-consent-err`} className={cn("text-sm font-medium", dark ? "text-amber" : "text-danger")}>
          {consentErr}
        </p>
      )}
      {turnstileSiteKey && <div className="cf-turnstile" data-sitekey={turnstileSiteKey} />}
      {state.status === "error" && state.message && (
        <p id={`${id}-status`} role="alert" className={cn("text-sm font-medium", dark ? "text-amber" : "text-danger")}>
          {state.message}
        </p>
      )}
      <p className={cn("text-xs", dark ? "text-paper/75" : "text-muted")}>
        We&apos;ll email you a link to confirm. No confirmation, no newsletter. <a href="/privacy" className="underline">Privacy</a>
      </p>
    </form>
  );
}
