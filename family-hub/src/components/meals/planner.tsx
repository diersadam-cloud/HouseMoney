"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus, ShoppingCart, TriangleAlert, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/badge";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input, Select } from "@/components/ui/field";
import { addPlanToList, deleteMeal, saveMeal } from "@/modules/meals/actions";
import { SLOT_LABELS, SLOTS, type Slot } from "@/lib/meals/week";
import { cn } from "@/lib/utils";

export interface PlanEntry { id: string; date: string; slot: Slot; title: string; recipeId: string | null; notes: string | null; warnings: string[] }
export interface PlannerProps {
  days: { date: string; label: string; isToday: boolean }[];
  entries: PlanEntry[];
  recipes: { id: string; title: string }[];
  groceryLists: { id: string; name: string }[];
  canCreate: boolean; canEdit: boolean; canAddToList: boolean;
}

function MealForm({ date, entry, recipes, onDone }: { date: string; entry?: PlanEntry; recipes: PlannerProps["recipes"]; onDone: () => void }) {
  const router = useRouter();
  const [slot, setSlot] = useState<Slot>(entry?.slot ?? "dinner");
  const [recipeId, setRecipeId] = useState(entry?.recipeId ?? "");
  const [title, setTitle] = useState(entry && !entry.recipeId ? entry.title : "");
  const [notes, setNotes] = useState(entry?.notes ?? "");
  const [err, setErr] = useState<string>();
  const [pending, start] = useTransition();
  return (
    <DialogContent title={entry ? "Edit meal" : "Plan a meal"} description={date}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); start(async () => {
        const r = await saveMeal(entry?.id ?? null, { date, slot, recipeId: recipeId || null, title: title || null, notes: notes || null });
        if (r.error) setErr(r.error); else { onDone(); router.refresh(); }
      }); }}>
        {err && <Alert tone="danger">{err}</Alert>}
        <Field id="m-slot" label="Meal">{(a) => <Select {...a} value={slot} onChange={(e) => setSlot(e.target.value as Slot)}>{SLOTS.map((s) => <option key={s} value={s}>{SLOT_LABELS[s]}</option>)}</Select>}</Field>
        <Field id="m-recipe" label="Recipe" hint="Recipes add their ingredients to the grocery list.">{(a) => (
          <Select {...a} value={recipeId} onChange={(e) => setRecipeId(e.target.value)}><option value="">No recipe — just type it below</option>{recipes.map((r) => <option key={r.id} value={r.id}>{r.title}</option>)}</Select>
        )}</Field>
        {!recipeId && <Field id="m-title" label="What's for this meal">{(a) => <Input {...a} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={100} placeholder="Leftovers" />}</Field>}
        <Field id="m-notes" label="Notes" optional>{(a) => <Input {...a} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500} placeholder="Grandma is coming" />}</Field>
        <div className="flex justify-end"><Button type="submit" disabled={pending}>{entry ? "Save" : "Add to plan"}</Button></div>
      </form>
    </DialogContent>
  );
}

export function MealPlanner(p: PlannerProps) {
  const router = useRouter();
  const [adding, setAdding] = useState<{ date: string; entry?: PlanEntry } | null>(null);
  const [listId, setListId] = useState(p.groceryLists[0]?.id ?? "");
  const [msg, setMsg] = useState<{ tone: "ok" | "danger"; text: string }>();
  const [pending, start] = useTransition();
  const from = p.days[0]!.date, to = p.days.at(-1)!.date;
  return (
    <div className="space-y-5">
      {p.canAddToList && (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-elevated p-3">
          <ShoppingCart className="h-5 w-5 text-accent" />
          {p.groceryLists.length === 0 ? <p className="text-sm text-muted">Make a grocery list on the Lists page to send this week&apos;s ingredients to it.</p> : (
            <>
              <span className="text-sm font-semibold">Add this week&apos;s ingredients to</span>
              <Select aria-label="Grocery list" value={listId} onChange={(e) => setListId(e.target.value)} className="h-10 w-auto">{p.groceryLists.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</Select>
              <Button size="sm" disabled={pending || !listId} onClick={() => start(async () => {
                const r = await addPlanToList(from, to, listId);
                setMsg(r.error ? { tone: "danger", text: r.error } : { tone: "ok", text: r.added ? `Added ${r.added} ${r.added === 1 ? "item" : "items"}. Things already on the list were skipped.` : "Nothing new to add — it's all on the list already." });
                router.refresh();
              })}>Add ingredients</Button>
            </>
          )}
        </div>
      )}
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      <ol className="grid gap-3 md:grid-cols-2 xl:grid-cols-7">
        {p.days.map((d) => {
          const meals = p.entries.filter((e) => e.date === d.date).sort((a, b) => SLOTS.indexOf(a.slot) - SLOTS.indexOf(b.slot));
          return (
            <li key={d.date} aria-label={d.label} data-today={d.isToday || undefined} className={cn("flex flex-col rounded-3xl bg-card p-4 shadow-card", d.isToday && "ring-2 ring-accent")}>
              <p className="font-display text-lg">{d.label}</p>
              <ul className="mt-2 flex-1 space-y-2">
                {meals.map((m) => (
                  <li key={m.id} className="rounded-2xl bg-ink/[0.03] p-2">
                    <p className="text-xs font-semibold uppercase tracking-wide text-muted">{SLOT_LABELS[m.slot]}</p>
                    {p.canEdit ? <button type="button" className="text-left font-semibold hover:underline" onClick={() => setAdding({ date: d.date, entry: m })}>{m.title}</button> : <p className="font-semibold">{m.title}</p>}
                    {m.notes && <p className="text-xs text-muted">{m.notes}</p>}
                    {m.warnings.map((w) => <p key={w} className="mt-1 flex items-start gap-1 text-xs font-semibold text-warning"><TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />{w}</p>)}
                    {p.canEdit && <button type="button" aria-label={`Remove ${m.title} on ${d.label}`} onClick={() => start(async () => { await deleteMeal(m.id); router.refresh(); })} className="mt-1 text-xs text-muted hover:text-danger"><Trash2 className="inline h-3 w-3" /> Remove</button>}
                  </li>
                ))}
                {meals.length === 0 && <li className="text-sm text-muted">Nothing planned</li>}
              </ul>
              {p.canCreate && <Button variant="ghost" size="sm" className="mt-2 self-start" aria-label={`Add a meal on ${d.label}`} onClick={() => setAdding({ date: d.date })}><Plus className="h-4 w-4" />Add</Button>}
            </li>
          );
        })}
      </ol>
      <Dialog open={adding !== null} onOpenChange={(o) => !o && setAdding(null)}>
        {adding && <MealForm key={adding.entry?.id ?? adding.date} date={adding.date} entry={adding.entry} recipes={p.recipes} onDone={() => setAdding(null)} />}
      </Dialog>
    </div>
  );
}
