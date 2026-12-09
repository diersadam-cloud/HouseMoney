"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/badge";
import { Checkbox, Field, Input } from "@/components/ui/field";
import { addSmartEntities, connectHomeAssistant, listHaEntities, removeSmartEntity, updateSmartEntity } from "@/modules/smarthome/actions";
import type { PanelEntity } from "@/lib/smarthome/panel";

type Found = { entityId: string; name: string; state: string; supported: boolean };

/** Admin-only: connect (or reconnect) Home Assistant, choose devices, rename/room/adults-only, remove. */
export function SmartHomeSetup({ connected, entities }: { connected: boolean; entities: PanelEntity[] }) {
  const router = useRouter();
  const [err, setErr] = useState<string>();
  const [msg, setMsg] = useState<string>();
  const [pending, start] = useTransition();
  const [showConnect, setShowConnect] = useState(!connected);
  const [found, setFound] = useState<Found[] | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [filter, setFilter] = useState("");
  const done = (r: { error?: string; message?: string }, ok?: () => void) => { if (r.error) { setErr(r.error); setMsg(undefined); } else { setErr(undefined); setMsg(r.message); ok?.(); router.refresh(); } };
  const shown = new Set(entities.map((e) => e.entityId));
  const list = (found ?? []).filter((f) => !shown.has(f.entityId) && (f.supported || filter) && `${f.name} ${f.entityId}`.toLowerCase().includes(filter.toLowerCase()));

  return (
    <div className="space-y-4" data-testid="smart-setup">
      {err && <Alert tone="danger">{err}</Alert>}
      {msg && <Alert tone="ok">{msg}</Alert>}
      {showConnect ? (
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); start(async () => done(await connectHomeAssistant({ url: f.get("url"), token: f.get("token"), name: f.get("name") || "Home Assistant" }), () => setShowConnect(false))); }}>
          <Field id="ha-url" label="Home Assistant address" hint="As this server reaches it, e.g. http://homeassistant.local:8123">
            {(a) => <Input {...a} name="url" required placeholder="http://homeassistant.local:8123" autoComplete="off" />}
          </Field>
          <Field id="ha-token" label="Long-lived access token" hint="In Home Assistant: your profile → Security → Long-lived access tokens → Create token. Stored encrypted; never shown again.">
            {(a) => <Input {...a} name="token" type="password" required autoComplete="off" />}
          </Field>
          <Field id="ha-name" label="Name" optional>{(a) => <Input {...a} name="name" placeholder="Home Assistant" maxLength={80} />}</Field>
          <div className="flex gap-2">
            <Button type="submit" disabled={pending}>{pending ? "Checking…" : "Connect"}</Button>
            {connected && <Button variant="secondary" onClick={() => setShowConnect(false)}>Cancel</Button>}
          </div>
        </form>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button disabled={pending} onClick={() => start(async () => { const r = await listHaEntities(); if (r.error) setErr(r.error); else { setErr(undefined); setFound(r.entities ?? []); } })}>Add devices</Button>
          <Button variant="secondary" onClick={() => setShowConnect(true)}>Change address or token</Button>
        </div>
      )}
      {found && (
        <div className="space-y-2 rounded-2xl border border-line p-3">
          <Input aria-label="Search devices" placeholder="Search (also shows other kinds of entity)" value={filter} onChange={(e) => setFilter(e.target.value)} />
          {list.length === 0 ? <p className="text-sm text-muted">Nothing new to add.</p> : (
            <ul className="max-h-80 space-y-1 overflow-auto">{list.map((f) => (
              <li key={f.entityId}>
                <Checkbox label={<span>{f.name} <span className="text-xs text-muted">{f.entityId} · {f.state}</span></span>} checked={picked.has(f.entityId)}
                  onChange={(e) => setPicked((p) => { const n = new Set(p); if (e.target.checked) n.add(f.entityId); else n.delete(f.entityId); return n; })} />
              </li>
            ))}</ul>
          )}
          <div className="flex gap-2">
            <Button disabled={pending || picked.size === 0} onClick={() => start(async () => done(await addSmartEntities((found ?? []).filter((f) => picked.has(f.entityId)).map((f) => ({ entityId: f.entityId, name: f.name.slice(0, 80) }))), () => { setFound(null); setPicked(new Set()); }))}>Add {picked.size || ""} selected</Button>
            <Button variant="secondary" onClick={() => { setFound(null); setPicked(new Set()); }}>Close</Button>
          </div>
        </div>
      )}
      {entities.length > 0 && (
        <details className="text-sm"><summary className="cursor-pointer font-semibold">Edit devices</summary>
          <ul className="mt-2 space-y-2">{entities.map((e) => <EditRow key={e.id} e={e} onDone={done} />)}</ul>
          <p className="mt-2 text-xs text-muted">Locks, garage doors and covers start as adults only. Only adults can unlock or open, whatever the setting.</p>
        </details>
      )}
    </div>
  );
}

function EditRow({ e, onDone }: { e: PanelEntity; onDone: (r: { error?: string; message?: string }) => void }) {
  const [name, setName] = useState(e.name);
  const [room, setRoom] = useState(e.room ?? "");
  const [adults, setAdults] = useState(e.adultsOnly);
  const [pending, start] = useTransition();
  return (
    <li className="flex flex-wrap items-end gap-2 rounded-xl border border-line p-2" data-testid={`edit-${e.entityId}`}>
      <label className="text-xs font-semibold">Name<Input value={name} onChange={(x) => setName(x.target.value)} maxLength={80} aria-label={`Name for ${e.entityId}`} /></label>
      <label className="text-xs font-semibold">Room<Input value={room} onChange={(x) => setRoom(x.target.value)} maxLength={60} aria-label={`Room for ${e.entityId}`} /></label>
      <Checkbox label="Adults only" checked={adults} onChange={(x) => setAdults(x.target.checked)} />
      <Button size="sm" disabled={pending} onClick={() => start(async () => onDone(await updateSmartEntity(e.id, { name, room, adultsOnly: adults })))}>Save</Button>
      <Button size="sm" variant="ghost" disabled={pending} aria-label={`Remove ${e.name}`} onClick={() => start(async () => onDone(await removeSmartEntity(e.id)))}>Remove</Button>
    </li>
  );
}
