"use client";
import { useActionState } from "react";
import { claimPairing } from "@/modules/devices/actions";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { Alert } from "@/components/ui/badge";

export function PairForm() {
  const [state, action, pending] = useActionState(claimPairing, null);
  return (
    <form action={action} className="space-y-4">
      {state?.error && <Alert tone="danger">{state.error}</Alert>}
      <Field id="code" label="Pairing code">
        {(a) => <Input {...a} name="code" required autoComplete="off" autoCapitalize="characters" spellCheck={false} placeholder="ABCD-1234" className="h-16 text-center font-mono text-3xl tracking-[0.25em] uppercase" maxLength={9} />}
      </Field>
      <Button type="submit" size="lg" className="w-full" disabled={pending}>{pending ? "Pairing…" : "Pair display"}</Button>
    </form>
  );
}
