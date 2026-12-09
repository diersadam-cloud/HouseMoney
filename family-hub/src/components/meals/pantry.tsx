"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ChefHat, Plus, ShoppingCart, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Alert, Badge } from "@/components/ui/badge";
import { Input, Select } from "@/components/ui/field";
import { addNamesToList, deletePantryItem, runningLow, savePantryItem } from "@/modules/meals/actions";
import type { RecipeMatch } from "@/lib/meals/pantry";
import { cn } from "@/lib/utils";

export interface PantryItem { id: string; name: string; quantity: string | null; category: string | null; location: string; low: boolean }
const PLACES = [["pantry", "Pantry"], ["fridge", "Fridge"], ["freezer", "Freezer"], ["other", "Other"]] as const;

export function Pantry({ items, lists, matches, canEdit, canList }: { items: PantryItem[]; lists: { id: string; name: string }[]; matches: RecipeMatch[]; canEdit: boolean; canList: boolean }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [qty, setQty] = useState("");
  const [loc, setLoc] = useState("pantry");
  const [listId, setListId] = useState(lists[0]?.id ?? "");
  const [msg, setMsg] = useState<{ tone: "ok" | "danger"; text: string }>();
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<{ error?: string; added?: number }>, ok?: (r: { added?: number }) => string) => start(async () => {
    const r = await fn();
    setMsg(r.error ? { tone: "danger", text: r.error } : ok ? { tone: "ok", text: ok(r) } : undefined);
    router.refresh();
  });
  return (
    <div className="grid gap-6 xl:grid-cols-[3fr_2fr]">
      <section className="space-y-4">
        {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
        {canEdit && (
          <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); run(async () => { const r = await savePantryItem(null, { name, quantity: qty || null, category: null, location: loc }); if (!r.error) { setName(""); setQty(""); } return r; }); }}>
            <Input aria-label="Item" placeholder="Add something you have, e.g. Rice" value={name} onChange={(e) => setName(e.target.value)} maxLength={100} className="min-w-48 flex-[3]" />
            <Input aria-label="Amount" placeholder="Amount" value={qty} onChange={(e) => setQty(e.target.value)} maxLength={40} className="w-28 flex-none" />
            <Select aria-label="Where" value={loc} onChange={(e) => setLoc(e.target.value)} className="w-32 flex-none">{PLACES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select>
            <Button type="submit" disabled={pending || !name.trim()}><Plus className="h-4 w-4" />Add</Button>
          </form>
        )}
        {canList && lists.length > 0 && (
          <label className="flex items-center gap-2 text-sm font-semibold">Running-low items go to
            <Select aria-label="Grocery list for running-low items" value={listId} onChange={(e) => setListId(e.target.value)} className="h-10 w-auto">{lists.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</Select>
          </label>
        )}
        {items.length === 0 ? <p className="py-6 text-center text-muted">Nothing here yet. Add what you have, or tick off groceries and they&apos;ll appear here.</p> : PLACES.map(([place, label]) => {
          const here = items.filter((i) => i.location === place);
          if (!here.length) return null;
          return (
            <section key={place} aria-label={label} className="rounded-3xl bg-card p-4 shadow-card">
              <h2 className="mb-2 font-display text-xl">{label}</h2>
              <ul className="divide-y divide-line">{here.map((i) => (
                <li key={i.id} className={cn("flex flex-wrap items-center gap-2 py-2", i.low && "opacity-70")} data-testid={`pantry-${i.name}`}>
                  <span className="flex-1 font-semibold">{i.name}{i.quantity && <span className="font-normal text-muted"> · {i.quantity}</span>}</span>
                  {i.low && <Badge tone="warning">Running low</Badge>}
                  {canList && !i.low && listId && <Button size="sm" variant="secondary" disabled={pending} onClick={() => run(() => runningLow(i.name, listId), (r) => (r.added ? `${i.name} added to the grocery list.` : `${i.name} is already on the grocery list.`))}><ShoppingCart className="h-4 w-4" />Running low</Button>}
                  {canEdit && <button type="button" aria-label={`Remove ${i.name}`} disabled={pending} onClick={() => run(() => deletePantryItem(i.id))} className="flex h-10 w-10 items-center justify-center rounded-full text-muted hover:bg-ink/5 hover:text-danger"><Trash2 className="h-4 w-4" /></button>}
                </li>
              ))}</ul>
            </section>
          );
        })}
      </section>
      <section aria-label="What can we make?" className="h-fit rounded-3xl bg-card p-5 shadow-card">
        <h2 className="mb-1 flex items-center gap-2 font-display text-xl"><ChefHat className="h-5 w-5 text-accent" />What can we make?</h2>
        <p className="mb-3 text-sm text-muted">Your recipes, ranked by what you have. Matching is by ingredient names, so check before you start.</p>
        {matches.length === 0 ? <p className="text-muted">Add recipes and pantry items to see ideas.</p> : (
          <ul className="space-y-3">{matches.slice(0, 12).map((m) => (
            <li key={m.id} className="rounded-2xl bg-elevated p-3" data-testid={`make-${m.title}`}>
              <p className="font-semibold">{m.title} <span className="text-sm font-normal text-muted">· {Math.round(m.score * 100)}% at home</span></p>
              {m.missing.length === 0 ? <p className="text-sm text-ok">You have everything.</p> : (
                <div className="mt-1 flex flex-wrap items-center gap-2 text-sm"><span className="text-muted">Missing: {m.missing.join(", ")}</span>
                  {canList && listId && <Button size="sm" variant="ghost" disabled={pending} onClick={() => run(() => addNamesToList(m.missing, listId), (r) => `Added ${r.added ?? 0} to the grocery list.`)}>Add missing to list</Button>}
                </div>
              )}
            </li>
          ))}</ul>
        )}
      </section>
    </div>
  );
}
