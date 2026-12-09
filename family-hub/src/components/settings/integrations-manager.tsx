"use client";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CalendarPlus, Link2, Plug, RefreshCw, Rss, Unplug } from "lucide-react";
import { Card, CardHeader, EmptyState } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Alert, Badge } from "@/components/ui/badge";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Checkbox, Field, Input, Select } from "@/components/ui/field";
import { addIcsSubscription, disconnectIntegration, listGoogleCalendars, saveGoogleSelection, syncNow } from "@/modules/integrations/actions";
import { checkHomeAssistant } from "@/modules/smarthome/actions";
import { MEMBER_COLORS } from "@/lib/utils";

interface Integ { id: string; provider: string; display_name: string; account_label: string | null; status: string; member_id: string | null; last_success_at: string | null; last_error_at: string | null; last_error: string | null; created_at: string }
interface Cal { id: string; name: string; color: string; integration_id: string | null; read_only: boolean; visibility: string; last_synced_at: string | null }
interface Health { check_key: string; status: string; detail: string | null; corrective_action: string | null; checked_at: string; latency_ms: number | null }
interface Run { integration_id: string; direction: string; status: string; created_count: number; updated_count: number; deleted_count: number; skipped_count: number; error: string | null; started_at: string }

const STATUS_TONE: Record<string, "ok" | "warning" | "danger" | "info" | "neutral"> = { connected: "ok", degraded: "warning", error: "danger", auth_expired: "danger", config_required: "info", disconnected: "neutral" };
const STATUS_LABEL: Record<string, string> = { connected: "Connected", degraded: "Degraded", error: "Error", auth_expired: "Reconnect needed", config_required: "Setup needed", disconnected: "Disconnected" };
const PROVIDER: Record<string, string> = { google_calendar: "Google Calendar", ics: "ICS feed", microsoft_calendar: "Microsoft", caldav: "CalDAV", home_assistant: "Home Assistant", gmail: "Gmail" };
const when = (s: string | null) => (s ? new Date(s).toLocaleString() : "never");

export function IntegrationsManager(p: {
  integrations: Integ[]; calendars: Cal[]; health: Health[]; runs: Run[]; googleConfigured: boolean; canCreate: boolean; canManageAll: boolean; canShare: boolean;
  myMemberId: string | null; autoOpen: string | null; members: { id: string; name: string }[];
}) {
  const router = useRouter();
  const [ics, setIcs] = useState(false);
  const [choosing, setChoosing] = useState<string | null>(p.autoOpen);
  const [msg, setMsg] = useState<{ tone: "ok" | "danger"; text: string }>();
  const [, start] = useTransition();
  const run = (fn: () => Promise<{ error?: string; message?: string }>) => start(async () => { const r = await fn(); setMsg(r.error ? { tone: "danger", text: r.error } : r.message ? { tone: "ok", text: r.message } : undefined); router.refresh(); });
  const weather = p.health.find((h) => h.check_key === "weather");
  const owner = (id: string | null) => p.members.find((m) => m.id === id)?.name;

  return (
    <div className="space-y-6">
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      {p.canCreate && (
        <div className="grid gap-3 md:grid-cols-2">
          <Card className="flex flex-col gap-3 p-5">
            <CardHeader title="Google Calendar" icon={<CalendarPlus className="h-4 w-4" />} />
            <p className="text-sm text-muted">Two-way sync for calendars you can edit; read-only for others. Each person connects their own account.</p>
            {p.googleConfigured
              ? <Button asChild className="self-start"><a href="/api/integrations/google/start"><Plug className="h-4 w-4" />Connect Google</a></Button>
              : <Alert tone="info" title="Not configured on this server">An administrator needs to create Google OAuth credentials and set GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET. See INTEGRATIONS.md.</Alert>}
          </Card>
          <Card className="flex flex-col gap-3 p-5">
            <CardHeader title="Calendar feed (ICS)" icon={<Rss className="h-4 w-4" />} />
            <p className="text-sm text-muted">Subscribe to a school, team, holiday or other calendar link (https:// or webcal://). Read-only.</p>
            <Button variant="secondary" className="self-start" onClick={() => setIcs(true)}><Link2 className="h-4 w-4" />Add a feed</Button>
          </Card>
        </div>
      )}

      <section>
        <h2 className="mb-3 text-2xl">Connected</h2>
        {p.integrations.length === 0 ? <EmptyState icon={<Plug />} title="Nothing connected yet" /> : (
          <ul className="grid gap-3 md:grid-cols-2">
            {p.integrations.map((i) => {
              const cals = p.calendars.filter((c) => c.integration_id === i.id);
              const lastRun = p.runs.find((r) => r.integration_id === i.id);
              const mine = i.member_id === p.myMemberId;
              const canManage = p.canManageAll || mine;
              return (
                <li key={i.id}>
                  <Card className="flex h-full flex-col gap-3 p-5">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-lg font-semibold">{i.display_name}</p>
                      <Badge tone={STATUS_TONE[i.status] ?? "neutral"}>{STATUS_LABEL[i.status] ?? i.status}</Badge>
                      <Badge>{PROVIDER[i.provider] ?? i.provider}</Badge>
                    </div>
                    <p className="text-sm text-muted">{i.account_label}{owner(i.member_id) && ` · connected by ${owner(i.member_id)}`}</p>
                    <p className="text-sm">Last successful sync: <b>{when(i.last_success_at)}</b></p>
                    {lastRun && <p className="text-xs text-muted">Last run {when(lastRun.started_at)}: {lastRun.status} · +{lastRun.created_count} ~{lastRun.updated_count} −{lastRun.deleted_count}{lastRun.skipped_count ? ` · ${lastRun.skipped_count} skipped` : ""}</p>}
                    {i.last_error && i.status !== "connected" && <Alert tone="danger">{i.last_error}</Alert>}
                    {cals.length > 0 && (
                      <ul className="flex flex-wrap gap-1.5">{cals.map((c) => <li key={c.id}><Badge><span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: c.color }} />{c.name}{c.read_only ? " (read-only)" : " (two-way)"}</Badge></li>)}</ul>
                    )}
                    {canManage && (
                      <div className="mt-auto flex flex-wrap gap-2">
                        {i.provider === "google_calendar" && <Button size="sm" onClick={() => setChoosing(i.id)}>Choose calendars</Button>}
                        {i.provider === "home_assistant"
                          ? <><Button size="sm" variant="secondary" onClick={() => run(() => checkHomeAssistant())}><RefreshCw className="h-4 w-4" />Check now</Button><Button size="sm" variant="secondary" asChild><a href="/smart-home">Choose devices</a></Button></>
                          : <Button size="sm" variant="secondary" onClick={() => run(() => syncNow(i.id))}><RefreshCw className="h-4 w-4" />Sync now</Button>}
                        {i.status === "auth_expired" && p.googleConfigured && mine && <Button size="sm" asChild><a href="/api/integrations/google/start">Reconnect</a></Button>}
                        <Button size="sm" variant="ghost" className="text-danger" onClick={() => {
                          const typed = prompt(i.provider === "home_assistant" ? `Disconnect “${i.display_name}”? The stored token and the device list are removed; nothing changes in Home Assistant (you can also delete the token there). Type DISCONNECT to confirm.` : `Disconnect “${i.display_name}”? Family Hub's copies of its ${cals.length} calendar(s) and their events will be removed (the original calendar is not changed). Type DISCONNECT to confirm.`);
                          if (typed) run(() => disconnectIntegration(i.id, typed.trim()));
                        }}><Unplug className="h-4 w-4" />Disconnect</Button>
                      </div>
                    )}
                  </Card>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section>
        <h2 className="mb-3 text-2xl">Service health</h2>
        <Card className="divide-y divide-line p-0">
          <HealthRow name="Weather (Open-Meteo)" h={weather} empty="No check yet — set the household location to enable weather." />
          {p.integrations.map((i) => <HealthRow key={i.id} name={i.display_name} h={p.health.find((x) => x.check_key === `integration:${i.id}`)} empty="No check yet — the first sync will record one." />)}
        </Card>
      </section>

      <Dialog open={ics} onOpenChange={setIcs}>{ics && <IcsDialog canShare={p.canShare} onDone={(m) => { setIcs(false); setMsg({ tone: "ok", text: m }); router.refresh(); }} />}</Dialog>
      <Dialog open={choosing !== null} onOpenChange={(o) => !o && setChoosing(null)}>
        {choosing && <GoogleChooser integrationId={choosing} canShare={p.canShare} onDone={(m) => { setChoosing(null); if (m) setMsg({ tone: "ok", text: m }); router.refresh(); }} />}
      </Dialog>
    </div>
  );
}

function HealthRow({ name, h, empty }: { name: string; h?: Health; empty: string }) {
  return (
    <div className="flex flex-wrap items-start gap-3 p-4">
      <p className="min-w-48 font-semibold">{name}</p>
      {h ? (
        <div className="min-w-0 flex-1 text-sm">
          <Badge tone={STATUS_TONE[h.status] ?? "neutral"}>{STATUS_LABEL[h.status] ?? h.status}</Badge>
          <span className="ml-2 text-muted">checked {when(h.checked_at)}{h.latency_ms !== null && ` · ${h.latency_ms} ms`}</span>
          {h.detail && <p className="mt-1">{h.detail}</p>}
          {h.corrective_action && h.status !== "connected" && <p className="mt-1 text-muted">What to do: {h.corrective_action}</p>}
        </div>
      ) : <p className="text-sm text-muted">{empty}</p>}
    </div>
  );
}

function IcsDialog({ canShare, onDone }: { canShare: boolean; onDone: (m: string) => void }) {
  const [url, setUrl] = useState("");
  const [name, setName] = useState("");
  const [color, setColor] = useState(MEMBER_COLORS[2]!);
  const [visibility, setVisibility] = useState(canShare ? "household" : "private");
  const [err, setErr] = useState<string>();
  const [pending, start] = useTransition();
  return (
    <DialogContent title="Subscribe to a calendar feed" description="Family Hub fetches the feed now to check it, then refreshes it every 15 minutes.">
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); start(async () => { const r = await addIcsSubscription({ url, name, color, visibility }); if (r.error) setErr(r.error); else onDone(r.message ?? "Subscribed."); }); }}>
        {err && <Alert tone="danger">{err}</Alert>}
        <Field id="ics-url" label="Feed link" hint="Private links are stored encrypted.">{(a) => <Input {...a} type="url" inputMode="url" value={url} onChange={(e) => setUrl(e.target.value)} required placeholder="webcal://…" />}</Field>
        <Field id="ics-name" label="Name">{(a) => <Input {...a} value={name} onChange={(e) => setName(e.target.value)} required maxLength={80} placeholder="School calendar" />}</Field>
        <Field id="ics-vis" label="Who can see it">{(a) => <Select {...a} value={visibility} onChange={(e) => setVisibility(e.target.value)}>{canShare && <option value="household">Everyone</option>}{canShare && <option value="adults">Adults only</option>}<option value="private">Only me</option></Select>}</Field>
        <div className="flex flex-wrap gap-2">{MEMBER_COLORS.map((c) => <button key={c} type="button" aria-label={c} aria-pressed={color === c} onClick={() => setColor(c)} className="h-9 w-9 rounded-full border-4" style={{ backgroundColor: c, borderColor: color === c ? "var(--ink)" : "transparent" }} />)}</div>
        <div className="flex justify-end"><Button type="submit" disabled={pending}>{pending ? "Checking feed…" : "Subscribe"}</Button></div>
      </form>
    </DialogContent>
  );
}

function GoogleChooser({ integrationId, canShare, onDone }: { integrationId: string; canShare: boolean; onDone: (m?: string) => void }) {
  type Row = { id: string; name: string; color: string; writable: boolean; primary: boolean; selected: boolean; pick: boolean; visibility: string; twoWay: boolean };
  const [rows, setRows] = useState<Row[] | null>(null);
  const [err, setErr] = useState<string>();
  const [pending, start] = useTransition();
  useEffect(() => {
    let live = true;
    void listGoogleCalendars(integrationId).then((r) => {
      if (!live) return;
      if (r.error) setErr(r.error);
      else setRows(r.calendars!.map((c) => ({ ...c, pick: c.selected || c.primary, visibility: canShare && !c.primary ? "household" : "private", twoWay: c.writable })));
    });
    return () => { live = false; };
  }, [integrationId, canShare]);
  const upd = (id: string, patch: Partial<Row>) => setRows((cur) => cur!.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  return (
    <DialogContent title="Choose Google calendars" description="Pick which calendars appear in Family Hub and who can see them." wide>
      {err && <Alert tone="danger" className="mb-4">{err}</Alert>}
      {!rows && !err && <p className="text-muted">Loading your calendars from Google…</p>}
      {rows && (
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); start(async () => {
          const r = await saveGoogleSelection(integrationId, rows.filter((x) => x.pick && !x.selected).map((x) => ({ id: x.id, name: x.name.slice(0, 80), color: x.color, visibility: x.visibility, twoWay: x.twoWay && x.writable })));
          if (r.error) setErr(r.error); else onDone(r.message);
        }); }}>
          <ul className="divide-y divide-line rounded-2xl border border-line">
            {rows.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-3 p-3">
                <Checkbox label={<span className="flex items-center gap-2"><span className="h-3 w-3 rounded-full" style={{ backgroundColor: r.color }} />{r.name}{r.primary && <Badge>Primary</Badge>}</span>} checked={r.pick} disabled={r.selected} onChange={(e) => upd(r.id, { pick: e.target.checked })} />
                <span className="flex-1" />
                {r.selected ? <Badge tone="ok">Added</Badge> : r.pick && (
                  <>
                    <Select aria-label={`Who can see ${r.name}`} value={r.visibility} onChange={(e) => upd(r.id, { visibility: e.target.value })} className="h-10 w-40">
                      {canShare && <option value="household">Everyone</option>}{canShare && <option value="adults">Adults only</option>}<option value="private">Only me</option>
                    </Select>
                    {r.writable && <Checkbox label="Two-way" checked={r.twoWay} onChange={(e) => upd(r.id, { twoWay: e.target.checked })} />}
                  </>
                )}
              </li>
            ))}
          </ul>
          <p className="text-sm text-muted">To stop showing a calendar later, delete it in Settings → Calendars or disconnect the account.</p>
          <div className="flex justify-end"><Button type="submit" disabled={pending}>Add selected</Button></div>
        </form>
      )}
    </DialogContent>
  );
}
