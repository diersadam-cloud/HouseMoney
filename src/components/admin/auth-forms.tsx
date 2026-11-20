"use client";
import { preservingSubmit } from "@/components/forms/use-preserving-submit";
import { useActionState, useState, useTransition } from "react";
import { signIn, verifyMfa, startEnrollment, setPassword, requestRecovery, type AuthState } from "@/modules/staff/auth-actions";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { Alert } from "@/components/ui/alert";

export function LoginForm() {
  const [state, action, pending] = useActionState<AuthState, FormData>(signIn, {});
  return (
    <form action={action} onSubmit={preservingSubmit(action)} className="space-y-4">
      {state.error && <Alert tone="error" role="alert">{state.error}</Alert>}
      <Field id="email" label="Email">{(a) => <Input {...a} name="email" type="email" autoComplete="username" required />}</Field>
      <Field id="password" label="Password">{(a) => <Input {...a} name="password" type="password" autoComplete="current-password" required />}</Field>
      <Button type="submit" className="w-full" disabled={pending}>{pending ? "Signing in…" : "Sign in"}</Button>
    </form>
  );
}

export function RecoveryForm() {
  const [state, action, pending] = useActionState<AuthState, FormData>(requestRecovery, {});
  if (state.message) return <Alert tone="success" role="status">{state.message}</Alert>;
  return (
    <form action={action} onSubmit={preservingSubmit(action)} className="space-y-4">
      {state.error && <Alert tone="error" role="alert">{state.error}</Alert>}
      <Field id="email" label="Staff email">{(a) => <Input {...a} name="email" type="email" autoComplete="username" required />}</Field>
      <Button type="submit" className="w-full" disabled={pending}>{pending ? "Sending…" : "Email me a reset link"}</Button>
    </form>
  );
}

export function MfaForm({ enrolled, next }: { enrolled: boolean; next?: string }) {
  const [state, action, pending] = useActionState<AuthState, FormData>(verifyMfa, {});
  const [enrollment, setEnrollment] = useState<AuthState["enrollment"]>();
  const [enrollError, setEnrollError] = useState<string>();
  const [starting, startTransition] = useTransition();
  const current = state.enrollment ?? enrollment;

  if (!enrolled && !current) {
    return (
      <div className="space-y-4">
        <p className="text-[0.95rem] text-ink">Staff accounts require an authenticator app (such as 1Password, Google Authenticator, or Authy). Set one up to continue.</p>
        {enrollError && <Alert tone="error" role="alert">{enrollError}</Alert>}
        <Button type="button" className="w-full" disabled={starting} onClick={() => startTransition(async () => { const r = await startEnrollment(); if (r.error) setEnrollError(r.error); else setEnrollment(r.enrollment); })}>
          {starting ? "Preparing…" : "Set up authenticator"}
        </Button>
      </div>
    );
  }
  return (
    <form action={action} onSubmit={preservingSubmit(action)} className="space-y-4">
      {current && (
        <div className="space-y-3">
          <p className="text-[0.95rem]">Scan this code with your authenticator app, then enter the 6-digit code it shows.</p>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={current.qr} alt="QR code for adding House Money to an authenticator app" width={180} height={180} className="mx-auto rounded-lg border border-line bg-white p-2" />
          <details className="text-sm">
            <summary className="cursor-pointer text-teal-dark">Can&apos;t scan? Enter this key instead</summary>
            <code className="mt-2 block break-all rounded bg-paper-200 p-2 font-mono text-xs">{current.secret}</code>
          </details>
          <input type="hidden" name="factorId" value={current.factorId} />
        </div>
      )}
      {next && <input type="hidden" name="next" value={next} />}
      {state.error && <Alert tone="error" role="alert">{state.error}</Alert>}
      <Field id="code" label="Authentication code">{(a) => <Input {...a} name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required className="num text-center text-xl tracking-[0.4em]" />}</Field>
      <Button type="submit" className="w-full" disabled={pending}>{pending ? "Verifying…" : "Verify"}</Button>
    </form>
  );
}

export function SetPasswordForm() {
  const [state, action, pending] = useActionState<AuthState, FormData>(setPassword, {});
  return (
    <form action={action} onSubmit={preservingSubmit(action)} className="space-y-4">
      {state.error && <Alert tone="error" role="alert">{state.error}</Alert>}
      <Field id="password" label="New password" hint="At least 12 characters with uppercase, lowercase, and a number.">{(a) => <Input {...a} name="password" type="password" autoComplete="new-password" minLength={12} required />}</Field>
      <Field id="confirm" label="Confirm new password">{(a) => <Input {...a} name="confirm" type="password" autoComplete="new-password" required />}</Field>
      <Button type="submit" className="w-full" disabled={pending}>{pending ? "Saving…" : "Save password"}</Button>
    </form>
  );
}
