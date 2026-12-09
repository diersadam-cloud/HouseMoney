"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { FileText, Image as ImageIcon, Paperclip, Plus, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Alert, Badge } from "@/components/ui/badge";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { deleteDocument, saveDocument } from "@/modules/house/document-actions";

export interface Doc {
  id: string; title: string; category: string; visibility: string; item_name: string | null; purchased_on: string | null; expires_on: string | null;
  remind_days_before: number; notes: string | null; file_name: string | null; mime_type: string | null; size_bytes: number | null; created_at: string;
}
const CATEGORIES: Record<string, string> = { warranty: "Warranty", manual: "Manual", receipt: "Receipt", insurance: "Insurance", medical: "Medical", school: "School", identity: "ID & passports", other: "Other" };
const size = (n: number | null) => (n == null ? "" : n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);
const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400_000);
const fmt = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" });

export function DocumentsBoard({ docs, today, canCreate, canEdit, canDelete, isAdult }: { docs: Doc[]; today: string; canCreate: boolean; canEdit: boolean; canDelete: boolean; isAdult: boolean }) {
  const [editing, setEditing] = useState<Doc | "new" | null>(null);
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("");
  const shown = docs.filter((d) => (!cat || d.category === cat) && `${d.title} ${d.item_name ?? ""} ${d.notes ?? ""}`.toLowerCase().includes(q.toLowerCase()));
  const expiring = docs.filter((d) => d.expires_on && daysBetween(today, d.expires_on) <= d.remind_days_before && daysBetween(today, d.expires_on) >= -30);
  return (
    <div className="space-y-4">
      {expiring.length > 0 && (
        <Alert tone="warning" title="Ending soon">
          <ul>{expiring.map((d) => <li key={d.id}>{d.title}: {daysBetween(today, d.expires_on!) < 0 ? `ended ${fmt(d.expires_on!)}` : daysBetween(today, d.expires_on!) === 0 ? "ends today" : `ends ${fmt(d.expires_on!)}`}</li>)}</ul>
        </Alert>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Input className="max-w-xs" aria-label="Search documents" placeholder="Search" value={q} onChange={(e) => setQ(e.target.value)} />
        <Select className="max-w-[12rem]" aria-label="Category" value={cat} onChange={(e) => setCat(e.target.value)}>
          <option value="">All kinds</option>{Object.entries(CATEGORIES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </Select>
        {canCreate && <Button className="ml-auto" onClick={() => setEditing("new")}><Plus className="h-4 w-4" />Add document</Button>}
      </div>
      {shown.length === 0 ? <p className="text-muted">{docs.length ? "Nothing matches." : "No documents yet. Add warranties, manuals and receipts so they're easy to find."}</p> : (
        <ul className="grid gap-3 md:grid-cols-2" data-testid="documents">
          {shown.map((d) => (
            <li key={d.id} className="rounded-2xl border border-line bg-card p-4" data-testid={`doc-${d.title}`}>
              <div className="flex items-start gap-3">
                <span aria-hidden className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-ink/5">{d.category === "warranty" ? <ShieldCheck className="h-5 w-5" /> : d.mime_type?.startsWith("image/") ? <ImageIcon className="h-5 w-5" /> : <FileText className="h-5 w-5" />}</span>
                <div className="min-w-0 flex-1">
                  <p className="break-words font-semibold">{d.title}</p>
                  <p className="text-sm text-muted">{CATEGORIES[d.category]}{d.item_name ? ` · ${d.item_name}` : ""}{d.visibility === "adults" ? " · adults only" : ""}</p>
                  {(d.purchased_on || d.expires_on) && <p className="text-sm">{d.purchased_on && `Bought ${fmt(d.purchased_on)}`}{d.purchased_on && d.expires_on && " · "}{d.expires_on && `${d.category === "warranty" ? "Warranty until" : "Valid until"} ${fmt(d.expires_on)}`}</p>}
                  {d.expires_on && d.expires_on < today && <Badge tone="danger">Ended</Badge>}
                  {d.notes && <p className="mt-1 whitespace-pre-wrap text-sm">{d.notes}</p>}
                </div>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                {d.file_name && <>
                  <Button size="sm" asChild><a href={`/api/documents/${d.id}`} target="_blank" rel="noopener"><Paperclip className="h-4 w-4" />Open {d.file_name.split(".").pop()?.toUpperCase()} ({size(d.size_bytes)})</a></Button>
                  <Button size="sm" variant="secondary" asChild><a href={`/api/documents/${d.id}?download=1`} aria-label={`Download ${d.title}`}>Download</a></Button>
                </>}
                {canEdit && <Button size="sm" variant="secondary" onClick={() => setEditing(d)}>Edit</Button>}
                {canDelete && <DeleteButton d={d} />}
              </div>
            </li>
          ))}
        </ul>
      )}
      <Dialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)}>
        {editing !== null && <DocForm d={editing === "new" ? null : editing} isAdult={isAdult} onDone={() => setEditing(null)} />}
      </Dialog>
    </div>
  );
}

function DeleteButton({ d }: { d: Doc }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string>();
  return (
    <>
      <Button size="sm" variant="ghost" className="text-danger" disabled={pending} aria-label={`Delete ${d.title}`}
        onClick={() => { if (confirm(`Delete “${d.title}”${d.file_name ? " and its file" : ""}? This can't be undone.`)) start(async () => { const r = await deleteDocument(d.id); if (r.error) setErr(r.error); else router.refresh(); }); }}>Delete</Button>
      {err && <Alert tone="danger">{err}</Alert>}
    </>
  );
}

function DocForm({ d, isAdult, onDone }: { d: Doc | null; isAdult: boolean; onDone: () => void }) {
  const router = useRouter();
  const [err, setErr] = useState<string>();
  const [pending, start] = useTransition();
  return (
    <DialogContent title={d ? "Edit document" : "Add a document"} description="PDFs and photos up to 20 MB. Files are private to your household.">
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); start(async () => { const r = await saveDocument(d?.id ?? null, f); if (r.error) setErr(r.error); else { onDone(); router.refresh(); } }); }}>
        {err && <Alert tone="danger">{err}</Alert>}
        <Field id="doc-title" label="Title">{(a) => <Input {...a} name="title" defaultValue={d?.title} required maxLength={120} />}</Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field id="doc-cat" label="Kind">{(a) => <Select {...a} name="category" defaultValue={d?.category ?? "warranty"}>{Object.entries(CATEGORIES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>}</Field>
          <Field id="doc-item" label="Item or person" optional>{(a) => <Input {...a} name="itemName" defaultValue={d?.item_name ?? ""} maxLength={120} placeholder="e.g. Dishwasher" />}</Field>
          <Field id="doc-bought" label="Bought on" optional>{(a) => <Input {...a} name="purchasedOn" type="date" defaultValue={d?.purchased_on ?? ""} />}</Field>
          <Field id="doc-ends" label="Ends or expires on" optional>{(a) => <Input {...a} name="expiresOn" type="date" defaultValue={d?.expires_on ?? ""} />}</Field>
          <Field id="doc-remind" label="Remind adults this many days before">{(a) => <Input {...a} name="remindDaysBefore" type="number" min={0} max={365} defaultValue={d?.remind_days_before ?? 30} />}</Field>
          <Field id="doc-vis" label="Who can see it">{(a) => <Select {...a} name="visibility" defaultValue={d?.visibility ?? "household"}><option value="household">Everyone in the house</option>{isAdult && <option value="adults">Adults only</option>}</Select>}</Field>
        </div>
        <Field id="doc-notes" label="Notes" optional>{(a) => <Textarea {...a} name="notes" defaultValue={d?.notes ?? ""} maxLength={2000} rows={3} placeholder="Serial number, where the original is kept, who to call…" />}</Field>
        <Field id="doc-file" label={d?.file_name ? `Replace file (now ${d.file_name})` : "File"} optional>{(a) => <Input {...a} name="file" type="file" accept="application/pdf,image/jpeg,image/png,image/webp" />}</Field>
        <Button type="submit" disabled={pending}>{pending ? "Saving…" : d ? "Save" : "Add document"}</Button>
      </form>
    </DialogContent>
  );
}
