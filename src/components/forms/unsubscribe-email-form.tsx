"use client";
import { preservingSubmit } from "@/components/forms/use-preserving-submit";
import { useActionState, useId } from "react";
import { unsubscribeByEmail, type FormState } from "@/modules/subscriptions/actions";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { Alert } from "@/components/ui/alert";

export function UnsubscribeEmailForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(unsubscribeByEmail, { status: "idle" });
  const id = useId();
  if (state.status === "success") return <Alert tone="success" title="Unsubscribed" role="status">{state.message}</Alert>;
  return (
    <form action={action} onSubmit={preservingSubmit(action)} noValidate className="space-y-4">
      <div aria-hidden className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
        <label>Leave empty<input type="text" name="website" tabIndex={-1} autoComplete="off" defaultValue="" /></label>
      </div>
      {state.status === "error" && !state.fieldErrors && <Alert tone="error" role="alert">{state.message}</Alert>}
      <Field id={`${id}-email`} label="Email address to unsubscribe" error={state.fieldErrors?.email}>
        {(a) => <Input {...a} name="email" type="email" autoComplete="email" maxLength={254} required />}
      </Field>
      <Button type="submit" disabled={pending}>{pending ? "Working…" : "Unsubscribe"}</Button>
    </form>
  );
}
