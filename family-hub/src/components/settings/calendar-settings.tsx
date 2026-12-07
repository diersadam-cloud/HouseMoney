"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CalendarDays, Lock, Pencil, Plus, RefreshCw, Trash2, Users } from "lucide-react";
import { Card, EmptyState } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Alert, Badge } from "@/components/ui/badge";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Checkbox, Field, Input, Select } from "@/components/ui/field";
import { deleteCalendarAction, saveCalendarAction, toggleCalendarOnDashboard } from "@/modules/calendar/actions";
import { MEMBER_COLORS } from "@/lib/utils";

interface Cal { id: string; name: string; color: string; kind: string; visibility: string; owner_member_id: string | null; source: string; read_only: boolean; show_on_dashboard: boolean; last_synced_at: string | null; integration_id: string | null }
const KINDS = ["family", "personal", "school", "work", "maintenance", "meals", "holidays", "other"] as const;
const VIS: Record<string, string> = { household: "Everyone in the household", adults: "Adults only", private: "Only the owner" };
const SOURCE: Record<string, string> = { local: "Family Hub", google: "Google", microsoft: "Microsoft", caldav: "CalDAV", ics: "ICS feed" };

export function CalendarSettings({ calendars, members, canCreate, canManage, myMemberId }: { calendars: Cal[]; members: { id: string; name: string }[]; canCreate: boolean; canManage: boolean; myMemberId: string | null }) {
  const router = useRouter();
  const [editing, setEditing] = useState<Cal | "new" | null>(null);
  const [error, setError] = useState<string>();
  const [, start] = useTransition();
  const owner = (id: string | null) => members.find((m) => m.id === id)?.name;
  const run = (fn: () => Promise<{ error?: string }>) => start(async () => { const r = await fn(); setError(r.error); router.refresh(); });

  return (
    <div className="space-y-4">
      {error && <Alert tone="danger">{error}</Alert>}
      {canCreate && <div className="flex justify-end"><Button onClick={() => setEditing("new")}><Plus className="h-4 w-4" />New calendar</Button></div>}
      {calendars.length === 0 ? <EmptyState icon={<CalendarDays />} title="No calendars yet">Create one to start adding events.</EmptyState> : (
        <ul className="grid gap-3 md:grid-cols-2">
          {calendars.map((c) => {
            const mine = c.owner_member_id === myMemberId;
            const editable = c.source === "local" && (canManage || mine);
            return (
              <li key={c.id}>
                <Card className="flex h-full flex-col gap-3 p-5">
                  <div className="flex items-start gap-3">
                    <span className="mt-1 h-5 w-5 shrink-0 rounded-full" style={{ backgroundColor: c.color }} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-lg font-semibold">{c.name}</p>
                      <div className="mt-1 flex flex-wrap gap-1.5">
                        <Badge>{c.kind}</Badge>
                        <Badge tone={c.visibility === "household" ? "ok" : "info"}>{c.visibility === "private" ? <Lock className="h-3 w-3" /> : <Users className="h-3 w-3" />}{VIS[c.visibility]}</Badge>
                        {c.source !== "local" && <Badge tone="accent">{SOURCE[c.source]}{c.read_only && " · read-only"}</Badge>}
                        {owner(c.owner_member_id) && <Badge>{owner(c.owner_member_id)}</Badge>}
                      </div>
                      {c.source !== "local" && <p className="mt-2 flex items-center gap-1 text-xs text-muted"><RefreshCw className="h-3 w-3" />{c.last_synced_at ? `Synced ${new Date(c.last_synced_at).toLocaleString()}` : "Not synced yet"}</p>}
                    </div>
                  </div>
                  <div className="mt-auto flex flex-wrap items-center gap-2">
                    <Checkbox label="Show on dashboard" checked={c.show_on_dashboard} disabled={!editable && !canManage} onChange={(e) => run(() => toggleCalendarOnDashboard(c.id, e.target.checked))} />
                    <span className="flex-1" />
                    {editable && <Button size="sm" variant="secondary" onClick={() => setEditing(c)}><Pencil className="h-4 w-4" />Edit</Button>}
                    {(canManage || (mine && c.source !== "ics")) && c.source !== "ics" && <Button size="sm" variant="ghost" className="text-danger" onClick={() => { if (confirm(c.source === "local" ? `Delete “${c.name}” and all of its events? This cannot be undone.` : `Stop showing “${c.name}”? Family Hub's synced copy is removed; the calendar in ${SOURCE[c.source]} is not changed.`)) run(() => deleteCalendarAction(c.id)); }}><Trash2 className="h-4 w-4" />{c.source === "local" ? "Delete" : "Remove"}</Button>}
                  </div>
                </Card>
              </li>
            );
          })}
        </ul>
      )}
      <Dialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)}>
        {editing !== null && <CalendarDialog cal={editing === "new" ? null : editing} canShare={canManage} onDone={(e) => { setError(e); if (!e) { setEditing(null); router.refresh(); } }} />}
      </Dialog>
    </div>
  );
}

function CalendarDialog({ cal, canShare, onDone }: { cal: Cal | null; canShare: boolean; onDone: (error?: string) => void }) {
  const [name, setName] = useState(cal?.name ?? "");
  const [color, setColor] = useState(cal?.color ?? MEMBER_COLORS[0]!);
  const [kind, setKind] = useState(cal?.kind ?? "family");
  const [visibility, setVisibility] = useState(cal?.visibility ?? (canShare ? "household" : "private"));
  const [err, setErr] = useState<string>();
  const [pending, start] = useTransition();
  return (
    <DialogContent title={cal ? "Edit calendar" : "New calendar"}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); start(async () => { const r = await saveCalendarAction(cal?.id ?? null, { name, color, kind, visibility, personal: kind === "personal" }); setErr(r.error); onDone(r.error); }); }}>
        {err && <Alert tone="danger">{err}</Alert>}
        <Field id="cal-name" label="Name">{(a) => <Input {...a} value={name} onChange={(e) => setName(e.target.value)} required maxLength={80} />}</Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="cal-kind" label="Type">{(a) => <Select {...a} value={kind} onChange={(e) => setKind(e.target.value)}>{KINDS.map((k) => <option key={k} value={k}>{k[0]!.toUpperCase() + k.slice(1)}</option>)}</Select>}</Field>
          <Field id="cal-vis" label="Who can see it">{(a) => <Select {...a} value={visibility} onChange={(e) => setVisibility(e.target.value)}>{Object.entries(VIS).filter(([k]) => canShare || k === "private").map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>}</Field>
        </div>
        <fieldset><legend className="mb-2 text-sm font-semibold">Color</legend>
          <div className="flex flex-wrap gap-2">{MEMBER_COLORS.map((c) => <button key={c} type="button" aria-label={c} aria-pressed={color === c} onClick={() => setColor(c)} className="h-10 w-10 rounded-full border-4" style={{ backgroundColor: c, borderColor: color === c ? "var(--ink)" : "transparent" }} />)}</div>
        </fieldset>
        <div className="flex justify-end"><Button type="submit" disabled={pending}>Save</Button></div>
      </form>
    </DialogContent>
  );
}
