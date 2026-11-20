"use client";
import { preservingSubmit } from "@/components/forms/use-preserving-submit";
import { useActionState, useId } from "react";
import { submitInquiry } from "@/modules/advertising/inquiry-actions";
import { INTEREST_OPTIONS } from "@/modules/advertising/inquiry-options";
import type { FormState } from "@/modules/subscriptions/actions";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/field";
import { Alert } from "@/components/ui/alert";

export function InquiryForm({ token }: { token: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(submitInquiry, { status: "idle" });
  const id = useId();
  const fe = state.fieldErrors ?? {};
  if (state.status === "success") {
    return (
      <Alert tone="success" title="Inquiry received" role="status">
        {state.message}
      </Alert>
    );
  }
  return (
    <form action={action} onSubmit={preservingSubmit(action)} noValidate className="space-y-5">
      <input type="hidden" name="t" value={token} />
      <div aria-hidden className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
        <label>
          Leave this empty
          <input type="text" name="company_url_confirm" tabIndex={-1} autoComplete="off" defaultValue="" />
        </label>
      </div>
      {state.status === "error" && state.message && (
        <Alert tone="error" role="alert">
          {state.message}
        </Alert>
      )}
      <div className="grid gap-5 sm:grid-cols-2">
        <Field id={`${id}-company`} label="Company" error={fe.company}>
          {(a) => <Input {...a} name="company" autoComplete="organization" maxLength={200} required />}
        </Field>
        <Field id={`${id}-name`} label="Your name" error={fe.contact_name}>
          {(a) => <Input {...a} name="contact_name" autoComplete="name" maxLength={120} required />}
        </Field>
        <Field id={`${id}-email`} label="Work email" error={fe.email}>
          {(a) => <Input {...a} name="email" type="email" autoComplete="email" maxLength={254} required />}
        </Field>
        <Field id={`${id}-phone`} label="Phone" optional error={fe.phone}>
          {(a) => <Input {...a} name="phone" type="tel" autoComplete="tel" maxLength={40} />}
        </Field>
        <Field id={`${id}-website`} label="Company website" optional error={fe.website} className="sm:col-span-2">
          {(a) => <Input {...a} name="website" type="url" inputMode="url" placeholder="https://" maxLength={500} />}
        </Field>
      </div>
      <fieldset>
        <legend className="text-sm font-semibold text-navy">What are you interested in?</legend>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          {INTEREST_OPTIONS.map(([value, label]) => (
            <label key={value} className="flex items-center gap-2.5 rounded-lg border border-line bg-white px-3 py-2.5 text-[0.95rem]">
              <input type="checkbox" name="campaign_interests" value={value} className="size-4 accent-teal" />
              {label}
            </label>
          ))}
        </div>
      </fieldset>
      <Field id={`${id}-timing`} label="Timing" optional hint="For example, “Q2 next year” or “flexible.”" error={fe.timing}>
        {(a) => <Input {...a} name="timing" maxLength={200} />}
      </Field>
      <Field id={`${id}-message`} label="Tell us about your goals" error={fe.message} hint="Please don't include consumer data or anything confidential.">
        {(a) => <Textarea {...a} name="message" rows={6} maxLength={5000} required />}
      </Field>
      <p className="text-sm text-muted">
        We use these details only to respond to this inquiry. Submitting doesn&apos;t subscribe you to anything. See our{" "}
        <a href="/privacy" className="text-teal-dark underline">privacy notice</a>.
      </p>
      <Button type="submit" disabled={pending} size="lg">
        {pending ? "Sending…" : "Send inquiry"}
      </Button>
    </form>
  );
}
