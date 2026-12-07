"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/badge";
import { DialogContent } from "@/components/ui/dialog";
import { Field, Input, Select } from "@/components/ui/field";
import { createList, deleteList, setListArchived, updateList } from "@/modules/lists/actions";

export interface ListMeta { id: string; name: string; kind: string; visibility: string; color: string | null; archived_at: string | null }

/** Create or edit a list. With `list`, also offers archive and (confirmed) delete. */
export function ListForm({ list, canAdults, onDone }: { list?: ListMeta; canAdults: boolean; onDone: () => void }) {
  const router = useRouter();
  const [name, setName] = useState(list?.name ?? "");
  const [kind, setKind] = useState(list?.kind ?? "todo");
  const [visibility, setVisibility] = useState(list?.visibility ?? "household");
  const [confirm, setConfirm] = useState("");
  const [err, setErr] = useState<string>();
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<{ error?: string; id?: string }>, after?: (r: { id?: string }) => void) => start(async () => {
    const r = await fn();
    if (r.error) { setErr(r.error); return; }
    onDone();
    if (after) after(r); else router.refresh();
  });
  return (
    <DialogContent title={list ? "List settings" : "New list"}>
      <form className="space-y-4" onSubmit={(e) => {
        e.preventDefault();
        const input = { name, kind, visibility, color: list?.color ?? null };
        if (list) run(() => updateList(list.id, input));
        else run(() => createList(input), (r) => router.push(`/lists/${r.id}`));
      }}>
        {err && <Alert tone="danger">{err}</Alert>}
        <Field id="l-name" label="Name">{(a) => <Input {...a} value={name} onChange={(e) => setName(e.target.value)} required maxLength={60} placeholder="Groceries" />}</Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="l-kind" label="Type">{(a) => <Select {...a} value={kind} onChange={(e) => setKind(e.target.value)}><option value="todo">To-do</option><option value="grocery">Grocery (quantities and aisles)</option></Select>}</Field>
          <Field id="l-vis" label="Who can see it">{(a) => (
            <Select {...a} value={visibility} onChange={(e) => setVisibility(e.target.value)}>
              <option value="household">Everyone</option>
              {canAdults && <option value="adults">Adults only</option>}
              <option value="private">Only me</option>
            </Select>
          )}</Field>
        </div>
        <div className="flex justify-end"><Button type="submit" disabled={pending}>{list ? "Save" : "Create list"}</Button></div>
      </form>
      {list && (
        <div className="mt-8 space-y-4 border-t border-line pt-6">
          <Button variant="secondary" disabled={pending} onClick={() => run(() => setListArchived(list.id, !list.archived_at))}>{list.archived_at ? "Restore list" : "Archive list"}</Button>
          <div className="space-y-2">
            <p className="text-sm text-muted">Deleting removes the list and all its items permanently. Type <strong>{list.name}</strong> to confirm.</p>
            <div className="flex gap-2">
              <Input aria-label="Type the list name to confirm" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
              <Button variant="danger" disabled={pending || confirm !== list.name} onClick={() => run(() => deleteList(list.id, confirm), () => { router.push("/lists"); router.refresh(); })}>Delete</Button>
            </div>
          </div>
        </div>
      )}
    </DialogContent>
  );
}
