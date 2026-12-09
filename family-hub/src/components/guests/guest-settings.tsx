"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Copy, Plus, X } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Alert, Badge } from "@/components/ui/badge";
import { Checkbox, Field, Input, Select, Textarea } from "@/components/ui/field";
import { createGuestPass, revokeGuestPass, saveHouseInfo } from "@/modules/house/guest-actions";

interface Contact { name: string; relation: string; phone: string }
export interface Pass { id: string; label: string; expires_at: string; revoked_at: string | null; last_used_at: string | null; use_count: number }

export function HouseInfoForm({ initial, kids }: { initial: { contacts: Contact[]; wifiName: string | null; wifiPassword: string | null; bedtimes: Record<string, string>; notes: string | null }; kids: { id: string; name: string }[] }) {
  const router = useRouter();
  const [contacts, setContacts] = useState<Contact[]>(initial.contacts.length ? initial.contacts : [{ name: "", relation: "", phone: "" }]);
  const [wifiName, setWifiName] = useState(initial.wifiName ?? "");
  const [wifiPassword, setWifiPassword] = useState(initial.wifiPassword ?? "");
  const [bedtimes, setBedtimes] = useState<Record<string, string>>(initial.bedtimes);
  const [notes, setNotes] = useState(initial.notes ?? "");
  const [msg, setMsg] = useState<{ tone: "ok" | "danger"; text: string }>();
  const [pending, start] = useTransition();
  const setC = (i: number, k: keyof Contact, v: string) => setContacts(contacts.map((c, j) => (j === i ? { ...c, [k]: v } : c)));
  return (
    <Card className="p-5 sm:p-6">
      <h2 className="mb-1 font-display text-xl">House info</h2>
      <p className="mb-4 text-sm text-muted">What a babysitter or guest might need. Only adults see this in the app; a guest pass shows the parts you choose.</p>
      <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); start(async () => {
        const r = await saveHouseInfo({ contacts: contacts.filter((c) => c.name.trim() && c.phone.trim()), wifiName: wifiName || null, wifiPassword: wifiPassword || null, bedtimes, notes: notes || null });
        setMsg(r.error ? { tone: "danger", text: r.error } : { tone: "ok", text: "Saved." });
        router.refresh();
      }); }}>
        <fieldset><legend className="mb-2 text-sm font-semibold">Emergency contacts</legend>
          <ul className="space-y-2">{contacts.map((c, i) => (
            <li key={i} className="flex flex-wrap gap-2">
              <Input aria-label={`Contact ${i + 1} name`} placeholder="Name" value={c.name} onChange={(e) => setC(i, "name", e.target.value)} maxLength={60} className="min-w-40 flex-1" />
              <Input aria-label={`Contact ${i + 1} relation`} placeholder="Mom, neighbour, doctor…" value={c.relation} onChange={(e) => setC(i, "relation", e.target.value)} maxLength={40} className="w-44" />
              <Input aria-label={`Contact ${i + 1} phone`} placeholder="Phone" type="tel" value={c.phone} onChange={(e) => setC(i, "phone", e.target.value)} maxLength={30} className="w-44" />
              <button type="button" aria-label={`Remove contact ${i + 1}`} onClick={() => setContacts(contacts.filter((_, j) => j !== i))} className="flex h-12 w-10 items-center justify-center rounded-xl hover:bg-ink/5"><X className="h-4 w-4" /></button>
            </li>
          ))}</ul>
          {contacts.length < 10 && <Button type="button" size="sm" variant="ghost" onClick={() => setContacts([...contacts, { name: "", relation: "", phone: "" }])}><Plus className="h-4 w-4" />Add contact</Button>}
        </fieldset>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field id="wifi-name" label="Wi-Fi network" optional>{(a) => <Input {...a} value={wifiName} onChange={(e) => setWifiName(e.target.value)} maxLength={64} />}</Field>
          <Field id="wifi-pass" label="Wi-Fi password" optional hint="Consider a guest network.">{(a) => <Input {...a} value={wifiPassword} onChange={(e) => setWifiPassword(e.target.value)} maxLength={128} />}</Field>
        </div>
        {kids.length > 0 && (
          <fieldset><legend className="mb-2 text-sm font-semibold">Bedtimes</legend>
            <div className="grid gap-3 sm:grid-cols-3">{kids.map((k) => (
              <Field key={k.id} id={`bed-${k.id}`} label={k.name}>{(a) => <Input {...a} value={bedtimes[k.id] ?? ""} onChange={(e) => setBedtimes({ ...bedtimes, [k.id]: e.target.value })} maxLength={20} placeholder="8:00 pm" />}</Field>
            ))}</div>
          </fieldset>
        )}
        <Field id="house-notes" label="Good to know" optional hint="Routines, rules, where things are, the alarm code (only if you're comfortable sharing it).">{(a) => <Textarea {...a} rows={4} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={4000} />}</Field>
        {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
        <div className="flex justify-end"><Button type="submit" disabled={pending}>Save house info</Button></div>
      </form>
    </Card>
  );
}

const INCLUDE = [["contacts", "Emergency contacts"], ["kids", "Kids, allergies and bedtimes"], ["wifi", "Wi-Fi"], ["notes", "Good to know"], ["schedule", "Today's and tomorrow's schedule"], ["meals", "Meals"]] as const;

export function GuestPasses({ passes, now: nowIso }: { passes: Pass[]; now: string }) {
  const router = useRouter();
  const [label, setLabel] = useState("");
  const [hours, setHours] = useState("6");
  const [include, setInclude] = useState<Record<(typeof INCLUDE)[number][0], boolean>>({ contacts: true, kids: true, wifi: true, notes: true, schedule: true, meals: true });
  const [link, setLink] = useState<string>();
  const [copied, setCopied] = useState(false);
  const [msg, setMsg] = useState<string>();
  const [pending, start] = useTransition();
  const now = new Date(nowIso).getTime();
  return (
    <Card className="p-5 sm:p-6">
      <h2 className="mb-1 font-display text-xl">Guest and babysitter passes</h2>
      <p className="mb-4 text-sm text-muted">A link that works without an account, until it expires. Send it by text; anyone with the link can open it.</p>
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); start(async () => {
        const r = await createGuestPass({ label, hours, include });
        if (r.error) { setMsg(r.error); return; }
        setMsg(undefined); setLink(r.url); setCopied(false); setLabel(""); router.refresh();
      }); }}>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field id="gp-label" label="Who is it for">{(a) => <Input {...a} value={label} onChange={(e) => setLabel(e.target.value)} maxLength={60} placeholder="Babysitter Sam" />}</Field>
          <Field id="gp-hours" label="Works for">{(a) => <Select {...a} value={hours} onChange={(e) => setHours(e.target.value)}>{[[3, "3 hours"], [6, "6 hours"], [12, "12 hours"], [24, "1 day"], [72, "3 days"], [168, "7 days"]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select>}</Field>
        </div>
        <fieldset className="grid gap-2 sm:grid-cols-2"><legend className="mb-1 text-sm font-semibold">Show</legend>
          {INCLUDE.map(([k, l]) => <Checkbox key={k} label={l} checked={include[k]} onChange={(e) => setInclude({ ...include, [k]: e.target.checked })} />)}
        </fieldset>
        {msg && <Alert tone="danger">{msg}</Alert>}
        <Button type="submit" disabled={pending || !label.trim()}>Create pass</Button>
      </form>
      {link && (
        <Alert tone="ok" className="mt-4" title="Pass created — copy the link now (it isn't shown again)">
          <div className="mt-2 flex gap-2"><Input readOnly aria-label="Guest link" value={link} onFocus={(e) => e.target.select()} />
            <Button variant="secondary" onClick={() => { void navigator.clipboard.writeText(link); setCopied(true); }}><Copy className="h-4 w-4" />{copied ? "Copied" : "Copy"}</Button></div>
        </Alert>
      )}
      {passes.length > 0 && (
        <ul className="mt-5 divide-y divide-line" data-testid="guest-passes">{passes.map((p) => {
          const live = !p.revoked_at && new Date(p.expires_at).getTime() > now;
          return (
            <li key={p.id} className="flex flex-wrap items-center gap-2 py-2">
              <span className="flex-1 font-semibold">{p.label}</span>
              <Badge tone={live ? "ok" : "neutral"}>{p.revoked_at ? "Turned off" : live ? `Until ${new Date(p.expires_at).toLocaleString()}` : "Expired"}</Badge>
              <span className="text-xs text-muted">{p.use_count ? `Opened ${p.use_count}×` : "Not opened yet"}</span>
              {live && <Button size="sm" variant="ghost" disabled={pending} onClick={() => start(async () => { await revokeGuestPass(p.id); router.refresh(); })}>Turn off</Button>}
            </li>
          );
        })}</ul>
      )}
    </Card>
  );
}
