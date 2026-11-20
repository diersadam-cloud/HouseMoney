"use client";
import { useActionState } from "react";
import { preservingSubmit } from "@/components/forms/use-preserving-submit";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import type { ActionResult } from "@/modules/staff/session";

/** Generic form wrapper for staff server actions with accessible result messages. */
export function ActionForm({
  action,
  children,
  submitLabel,
  variant = "primary",
  confirm,
  className,
}: {
  action: (prev: ActionResult | null, fd: FormData) => Promise<ActionResult>;
  children?: React.ReactNode;
  submitLabel: string;
  variant?: "primary" | "secondary" | "danger" | "navy";
  confirm?: string;
  className?: string;
}) {
  const [state, formAction, pending] = useActionState<ActionResult | null, FormData>(action, null);
  return (
    <form
      action={formAction}
      className={className ?? "space-y-4"}
      onSubmit={preservingSubmit(formAction, () => (confirm ? window.confirm(confirm) : true))}
    >
      {children}
      {state && !state.ok && <Alert tone="error" role="alert">{state.error}</Alert>}
      {state?.ok && state.message && <Alert tone="success" role="status">{state.message}</Alert>}
      <Button type="submit" variant={variant} disabled={pending}>{pending ? "Working…" : submitLabel}</Button>
    </form>
  );
}
