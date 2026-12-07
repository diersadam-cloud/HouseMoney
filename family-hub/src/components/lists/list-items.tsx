"use client";
import { useOptimistic, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/badge";
import { Input, Select } from "@/components/ui/field";
import { addItem, clearCompleted, deleteItem, toggleItem } from "@/modules/lists/actions";
import { cn } from "@/lib/utils";

export interface Item { id: string; title: string; quantity: string | null; category: string | null; notes: string | null; assignee_member_id: string | null; due_date: string | null; done_at: string | null; done_by_member: string | null }

export function ListItems({ listId, kind, items, people, canEdit, large }: {
  listId: string; kind: string; items: Item[]; people: Record<string, string>; canEdit: boolean; large?: boolean;
}) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [qty, setQty] = useState("");
  const [cat, setCat] = useState("");
  const [assignee, setAssignee] = useState("");
  const [err, setErr] = useState<string>();
  const [pending, start] = useTransition();
  const [shown, toggleLocal] = useOptimistic(items, (cur: Item[], id: string) =>
    cur.map((i) => (i.id === id ? { ...i, done_at: i.done_at ? null : new Date().toISOString() } : i)));
  const grocery = kind === "grocery";
  const open = shown.filter((i) => !i.done_at);
  const doneItems = shown.filter((i) => i.done_at);
  const categories = [...new Set(items.map((i) => i.category).filter(Boolean))] as string[];
  const groups = grocery
    ? Object.entries(Object.groupBy(open, (i) => i.category || "Other")).sort(([a], [b]) => (a === "Other" ? 1 : b === "Other" ? -1 : a.localeCompare(b)))
    : [["", open] as const];

  const act = (fn: () => Promise<{ error?: string }>) => start(async () => { const r = await fn(); if (r.error) setErr(r.error); else { setErr(undefined); router.refresh(); } });
  const row = (i: Item) => (
    <li key={i.id} className="flex items-center gap-3 py-2" data-testid="list-item">
      <button type="button" role="checkbox" aria-checked={Boolean(i.done_at)} aria-label={`${i.done_at ? "Untick" : "Tick off"} ${i.title}`} disabled={!canEdit}
        onClick={() => start(async () => { toggleLocal(i.id); const r = await toggleItem(i.id, !i.done_at); if (r.error) setErr(r.error); router.refresh(); })}
        className={cn("flex shrink-0 items-center justify-center rounded-full border-2 transition", large ? "h-12 w-12" : "h-9 w-9", i.done_at ? "border-ok bg-ok text-white" : "border-line bg-card hover:border-accent")}>
        {i.done_at && <Check className="h-5 w-5" />}
      </button>
      <div className="min-w-0 flex-1">
        <p className={cn("break-words font-semibold", large && "text-xl", i.done_at && "text-muted line-through")}>
          {i.title}{i.quantity && <span className="font-normal text-muted"> · {i.quantity}</span>}
        </p>
        {(i.assignee_member_id || i.due_date || (i.done_at && i.done_by_member) || i.notes) && (
          <p className="text-xs text-muted">
            {[i.assignee_member_id && `For ${people[i.assignee_member_id] ?? "someone"}`, i.due_date && `Due ${i.due_date}`, i.done_at && i.done_by_member && `Done by ${people[i.done_by_member] ?? "someone"}`, i.notes].filter(Boolean).join(" · ")}
          </p>
        )}
      </div>
      {canEdit && !large && (
        <button type="button" aria-label={`Remove ${i.title}`} onClick={() => act(() => deleteItem(i.id))} className="flex h-10 w-10 items-center justify-center rounded-full text-muted hover:bg-ink/5 hover:text-danger"><Trash2 className="h-4 w-4" /></button>
      )}
    </li>
  );

  return (
    <div className="space-y-5">
      {err && <Alert tone="danger">{err}</Alert>}
      {canEdit && (
        <form className="flex flex-wrap gap-2" onSubmit={(e) => {
          e.preventDefault();
          act(async () => {
            const r = await addItem(listId, { title, quantity: qty || null, category: cat || null, assigneeMemberId: assignee || null });
            if (!r.error) { setTitle(""); setQty(""); }
            return r;
          });
        }}>
          <Input aria-label="New item" placeholder={grocery ? "Add an item, e.g. Milk" : "Add a task"} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} className="min-w-48 flex-[3]" />
          {grocery ? (
            <>
              <Input aria-label="Quantity" placeholder="Qty" value={qty} onChange={(e) => setQty(e.target.value)} maxLength={40} className="w-24 flex-none" />
              <Input aria-label="Aisle" placeholder="Aisle" list={`cats-${listId}`} value={cat} onChange={(e) => setCat(e.target.value)} maxLength={40} className="w-36 flex-none" />
              <datalist id={`cats-${listId}`}>{categories.map((c) => <option key={c} value={c} />)}</datalist>
            </>
          ) : (
            <Select aria-label="Assign to" value={assignee} onChange={(e) => setAssignee(e.target.value)} className="w-44 flex-none">
              <option value="">Anyone</option>
              {Object.entries(people).map(([id, n]) => <option key={id} value={id}>{n}</option>)}
            </Select>
          )}
          <Button type="submit" disabled={pending || !title.trim()}><Plus className="h-4 w-4" />Add</Button>
        </form>
      )}

      {open.length === 0 ? <p className="py-4 text-center text-muted">{items.length ? "All done!" : "Nothing here yet."}</p> : groups.map(([g, list]) => (
        <section key={g || "all"}>
          {grocery && <h3 className="mb-1 text-sm font-semibold uppercase tracking-wide text-muted">{g}</h3>}
          <ul className="divide-y divide-line">{list!.map(row)}</ul>
        </section>
      ))}

      {doneItems.length > 0 && (
        <details className="rounded-2xl bg-elevated p-3">
          <summary className="cursor-pointer font-semibold">Done ({doneItems.length})</summary>
          <ul className="mt-2 divide-y divide-line">{doneItems.map(row)}</ul>
          {canEdit && <Button variant="ghost" size="sm" className="mt-2" disabled={pending} onClick={() => act(() => clearCompleted(listId))}>Clear done items</Button>}
        </details>
      )}
    </div>
  );
}
