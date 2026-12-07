"use client";
import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Copy, LayoutDashboard, Pencil, Plus, Star, Trash2 } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Alert, Badge } from "@/components/ui/badge";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input, Select } from "@/components/ui/field";
import { createLayout, deleteLayout, setDefaultLayout, updateLayout } from "@/modules/dashboard/actions";

interface Row { id: string; name: string; orientation: string; is_default: boolean; widgetCount: number; devices: string[] }
type Editing = { mode: "new"; copyFrom?: Row } | { mode: "edit"; row: Row };

export function LayoutManager({ layouts }: { layouts: Row[] }) {
  const router = useRouter();
  const [editing, setEditing] = useState<Editing | null>(null);
  const [error, setError] = useState<string>();
  const [, start] = useTransition();
  const run = (fn: () => Promise<{ error?: string }>) => start(async () => { const r = await fn(); setError(r.error); router.refresh(); });
  return (
    <div className="space-y-4">
      {error && <Alert tone="danger">{error}</Alert>}
      <div className="flex justify-end"><Button onClick={() => setEditing({ mode: "new" })}><Plus className="h-4 w-4" />New layout</Button></div>
      <ul className="grid gap-3 md:grid-cols-2">
        {layouts.map((l) => (
          <li key={l.id}>
            <Card className="flex h-full flex-col gap-3 p-5">
              <div className="flex items-start gap-3">
                <LayoutDashboard className="mt-1 h-5 w-5 text-accent" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-lg font-semibold">{l.name}</p>
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    {l.is_default && <Badge tone="accent"><Star className="h-3 w-3" />Default</Badge>}
                    <Badge>{l.orientation}</Badge>
                    <Badge>{l.widgetCount} widget{l.widgetCount === 1 ? "" : "s"}</Badge>
                  </div>
                  {l.devices.length > 0 && <p className="mt-2 text-sm text-muted">Used by {l.devices.join(", ")}</p>}
                </div>
              </div>
              <div className="mt-auto flex flex-wrap gap-2">
                <Button size="sm" asChild><Link href={`/settings/dashboards/${l.id}`}>Edit widgets</Link></Button>
                <Button size="sm" variant="secondary" onClick={() => setEditing({ mode: "edit", row: l })}><Pencil className="h-4 w-4" />Rename</Button>
                <Button size="sm" variant="secondary" onClick={() => setEditing({ mode: "new", copyFrom: l })}><Copy className="h-4 w-4" />Copy</Button>
                {!l.is_default && <Button size="sm" variant="ghost" onClick={() => run(() => setDefaultLayout(l.id))}><Star className="h-4 w-4" />Make default</Button>}
                {!l.is_default && <Button size="sm" variant="ghost" className="text-danger" onClick={() => { if (confirm(`Delete layout “${l.name}”? Displays using it will fall back to the default.`)) run(() => deleteLayout(l.id)); }}><Trash2 className="h-4 w-4" />Delete</Button>}
              </div>
            </Card>
          </li>
        ))}
      </ul>
      <Dialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)}>
        {editing && <LayoutDialog editing={editing} onDone={(id) => { setEditing(null); if (id) router.push(`/settings/dashboards/${id}`); else router.refresh(); }} />}
      </Dialog>
    </div>
  );
}

function LayoutDialog({ editing, onDone }: { editing: Editing; onDone: (newId?: string) => void }) {
  const row = editing.mode === "edit" ? editing.row : editing.copyFrom;
  const [name, setName] = useState(editing.mode === "edit" ? editing.row.name : editing.copyFrom ? `${editing.copyFrom.name} copy` : "");
  const [orientation, setOrientation] = useState(row?.orientation ?? "landscape");
  const [err, setErr] = useState<string>();
  const [pending, start] = useTransition();
  return (
    <DialogContent title={editing.mode === "edit" ? "Rename layout" : editing.copyFrom ? `Copy “${editing.copyFrom.name}”` : "New layout"}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); start(async () => {
        if (editing.mode === "edit") { const r = await updateLayout(editing.row.id, { name, orientation }); if (r.error) setErr(r.error); else onDone(); }
        else { const r = await createLayout({ name, orientation }, editing.copyFrom?.id); if (r.error) setErr(r.error); else onDone(r.id); }
      }); }}>
        {err && <Alert tone="danger">{err}</Alert>}
        <Field id="layout-name" label="Name" hint="For example “Kitchen”, “Hallway portrait”.">{(a) => <Input {...a} value={name} onChange={(e) => setName(e.target.value)} required maxLength={60} />}</Field>
        <Field id="layout-orientation" label="Screen orientation">{(a) => <Select {...a} value={orientation} onChange={(e) => setOrientation(e.target.value)}><option value="landscape">Landscape</option><option value="portrait">Portrait</option><option value="any">Any</option></Select>}</Field>
        <div className="flex justify-end"><Button type="submit" disabled={pending}>Save</Button></div>
      </form>
    </DialogContent>
  );
}
