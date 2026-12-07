"use client";
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { Alert } from "@/components/ui/badge";
import type { FormState } from "@/modules/auth/actions";

export function AuthForm({ action, mode, next }: { action: (s: FormState, f: FormData) => Promise<FormState>; mode: "signin" | "signup"; next?: string }) {
  const [state, formAction, pending] = useActionState(action, null);
  if (state?.ok && state.message) return <Alert tone="ok" title="Almost there">{state.message}</Alert>;
  return (
    <form action={formAction} className="space-y-5" noValidate>
      {next && <input type="hidden" name="next" value={next} />}
      {state?.error && <Alert tone="danger">{state.error}</Alert>}
      <Field id="email" label="Email" error={state?.fieldErrors?.email}>
        {(a) => <Input {...a} name="email" type="email" autoComplete="email" required inputMode="email" />}
      </Field>
      <Field id="password" label="Password" error={state?.fieldErrors?.password} hint={mode === "signup" ? "At least 10 characters." : undefined}>
        {(a) => <Input {...a} name="password" type="password" autoComplete={mode === "signup" ? "new-password" : "current-password"} required minLength={10} />}
      </Field>
      <Button type="submit" size="lg" className="w-full" disabled={pending}>
        {pending ? "One moment…" : mode === "signup" ? "Create account" : "Sign in"}
      </Button>
    </form>
  );
}
