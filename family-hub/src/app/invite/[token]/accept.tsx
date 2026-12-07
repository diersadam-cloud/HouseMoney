"use client";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { Alert } from "@/components/ui/badge";
import { acceptInvite } from "@/modules/members/invite-actions";

export function AcceptInvite({ token, needsName }: { token: string; needsName: boolean }) {
  const [name, setName] = useState("");
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();
  return (
    <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); start(async () => { const r = await acceptInvite(token, name); if (r?.error) setError(r.error); }); }}>
      {error && <Alert tone="danger">{error}</Alert>}
      {needsName && <Field id="name" label="Your name">{(a) => <Input {...a} value={name} onChange={(e) => setName(e.target.value)} required maxLength={60} />}</Field>}
      <Button type="submit" size="lg" className="w-full" disabled={pending || (needsName && !name.trim())}>{pending ? "Joining…" : "Join household"}</Button>
    </form>
  );
}
