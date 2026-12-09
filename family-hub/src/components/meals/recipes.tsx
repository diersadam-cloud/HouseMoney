"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/badge";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input, Textarea } from "@/components/ui/field";
import { deleteRecipe, saveRecipe } from "@/modules/meals/actions";

export interface Recipe { id: string; title: string; notes: string | null; servings: number | null; source_url: string | null; ingredients: { name: string; quantity: string | null; category: string | null }[] }
type Row = { name: string; quantity: string; category: string };

function RecipeForm({ r, canDelete, onDone }: { r?: Recipe; canDelete: boolean; onDone: () => void }) {
  const router = useRouter();
  const [title, setTitle] = useState(r?.title ?? "");
  const [servings, setServings] = useState(r?.servings ? String(r.servings) : "");
  const [url, setUrl] = useState(r?.source_url ?? "");
  const [notes, setNotes] = useState(r?.notes ?? "");
  const [rows, setRows] = useState<Row[]>(r?.ingredients.length ? r.ingredients.map((i) => ({ name: i.name, quantity: i.quantity ?? "", category: i.category ?? "" })) : [{ name: "", quantity: "", category: "" }]);
  const [err, setErr] = useState<string>();
  const [pending, start] = useTransition();
  const set = (i: number, k: keyof Row, v: string) => setRows(rows.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  return (
    <DialogContent title={r ? "Edit recipe" : "New recipe"} wide>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); start(async () => {
        const res = await saveRecipe(r?.id ?? null, { title, servings: servings || null, sourceUrl: url || null, notes: notes || null,
          ingredients: rows.filter((x) => x.name.trim()).map((x) => ({ name: x.name, quantity: x.quantity || null, category: x.category || null })) });
        if (res.error) setErr(res.error); else { onDone(); router.refresh(); }
      }); }}>
        {err && <Alert tone="danger">{err}</Alert>}
        <div className="grid gap-3 sm:grid-cols-[1fr_8rem]">
          <Field id="rc-title" label="Recipe">{(a) => <Input {...a} value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={100} placeholder="Taco night" />}</Field>
          <Field id="rc-serv" label="Serves" optional>{(a) => <Input {...a} type="number" min={1} max={100} value={servings} onChange={(e) => setServings(e.target.value)} />}</Field>
        </div>
        <fieldset>
          <legend className="mb-2 text-sm font-semibold">Ingredients</legend>
          <ul className="space-y-2">
            {rows.map((x, i) => (
              <li key={i} className="flex gap-2">
                <Input aria-label={`Ingredient ${i + 1}`} value={x.name} onChange={(e) => set(i, "name", e.target.value)} maxLength={100} placeholder="Tortillas" className="flex-[3]" />
                <Input aria-label={`Amount ${i + 1}`} value={x.quantity} onChange={(e) => set(i, "quantity", e.target.value)} maxLength={40} placeholder="8" className="w-24 flex-none" />
                <Input aria-label={`Aisle ${i + 1}`} value={x.category} onChange={(e) => set(i, "category", e.target.value)} maxLength={40} placeholder="Bakery" className="w-32 flex-none" />
                <button type="button" aria-label={`Remove ingredient ${i + 1}`} onClick={() => setRows(rows.filter((_, j) => j !== i))} className="flex h-12 w-10 items-center justify-center rounded-xl text-muted hover:bg-ink/5"><X className="h-4 w-4" /></button>
              </li>
            ))}
          </ul>
          <Button type="button" variant="ghost" size="sm" className="mt-2" onClick={() => setRows([...rows, { name: "", quantity: "", category: "" }])}><Plus className="h-4 w-4" />Add ingredient</Button>
        </fieldset>
        <Field id="rc-notes" label="Method and notes" optional>{(a) => <Textarea {...a} rows={4} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={4000} />}</Field>
        <Field id="rc-url" label="Link" optional>{(a) => <Input {...a} type="url" value={url} onChange={(e) => setUrl(e.target.value)} maxLength={500} placeholder="https://" />}</Field>
        <div className="flex justify-between gap-2">
          {r && canDelete ? <Button type="button" variant="ghost" disabled={pending} onClick={() => { if (confirm(`Delete "${r.title}"? Planned meals that use it will keep their day but lose the recipe.`)) start(async () => { const res = await deleteRecipe(r.id); if (res.error) setErr(res.error); else { onDone(); router.refresh(); } }); }}>Delete recipe</Button> : <span />}
          <Button type="submit" disabled={pending}>{r ? "Save" : "Add recipe"}</Button>
        </div>
      </form>
    </DialogContent>
  );
}

export function RecipeBook({ recipes, canCreate, canEdit, canDelete }: { recipes: Recipe[]; canCreate: boolean; canEdit: boolean; canDelete: boolean }) {
  const [open, setOpen] = useState<Recipe | "new" | null>(null);
  return (
    <>
      {canCreate && <div className="mb-4 flex justify-end"><Button onClick={() => setOpen("new")}><Plus className="h-4 w-4" />New recipe</Button></div>}
      {recipes.length === 0 ? <p className="py-8 text-center text-muted">No recipes yet. Add the meals your family makes often.</p> : (
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {recipes.map((r) => (
            <li key={r.id} className="rounded-3xl bg-card p-5 shadow-card">
              <div className="flex items-start gap-2">
                <h2 className="flex-1 font-display text-xl">{r.title}</h2>
                {canEdit && <Button size="sm" variant="ghost" aria-label={`Edit ${r.title}`} onClick={() => setOpen(r)}>Edit</Button>}
              </div>
              {r.servings && <p className="text-sm text-muted">Serves {r.servings}</p>}
              <ul className="mt-2 list-disc pl-5 text-sm">{r.ingredients.map((i, k) => <li key={k}>{i.name}{i.quantity && <span className="text-muted"> — {i.quantity}</span>}</li>)}</ul>
              {r.notes && <p className="mt-2 whitespace-pre-line text-sm text-muted">{r.notes}</p>}
              {r.source_url && <a href={r.source_url} target="_blank" rel="noopener noreferrer nofollow" className="mt-2 inline-block text-sm text-accent underline underline-offset-4">Original recipe</a>}
            </li>
          ))}
        </ul>
      )}
      <Dialog open={open !== null} onOpenChange={(o) => !o && setOpen(null)}>
        {open && <RecipeForm key={open === "new" ? "new" : open.id} r={open === "new" ? undefined : open} canDelete={canDelete} onDone={() => setOpen(null)} />}
      </Dialog>
    </>
  );
}
