"use client";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { BatteryCharging, BatteryMedium, Gauge, MonitorSmartphone, Plus, RefreshCw, ShieldOff, SlidersHorizontal, Volume2, VolumeX } from "lucide-react";
import { PolicyEditor, RemoteControl, type CommandRow, type ManagedDevice } from "./device-control";
import { resolvePolicy, type DevicePolicy } from "@/lib/devices/policy";
import { Card, EmptyState } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Alert, Badge } from "@/components/ui/badge";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Checkbox, Field, Input, Select } from "@/components/ui/field";
import { createPairing, requestRefresh, revokeDevice, updateDevice } from "@/modules/devices/actions";
import { ROLE_LABELS } from "@/lib/permissions/defaults";
import type { DeviceSettings } from "@/lib/settings";

type Device = ManagedDevice & { name: string; device_type: string; layout_id: string | null; settings: DeviceSettings; allow_profile_switching: boolean; max_profile_role: string; intercom_enabled: boolean; allow_dropin: boolean;
  user_agent: string | null; refresh_requested_at: string | null; revoked_at: string | null; created_at: string;
};
interface Layout { id: string; name: string; is_default: boolean }

const ONLINE_MS = 3 * 60_000;

export function DeviceManager({ devices, layouts, canManage, pairUrl, now, householdPolicy, commands }: { devices: Device[]; layouts: Layout[]; canManage: boolean; pairUrl: string; now: string; householdPolicy: Partial<DevicePolicy>; commands: CommandRow[] }) {
  const router = useRouter();
  const [pairing, setPairing] = useState(false);
  const [editing, setEditing] = useState<Device | null>(null);
  const [controlling, setControlling] = useState<string | null>(null);
  const [defaults, setDefaults] = useState(false);
  const control = devices.find((d) => d.id === controlling) ?? null;
  const [error, setError] = useState<string>();
  const [, start] = useTransition();
  const run = (fn: () => Promise<{ error?: string }>) => start(async () => { const r = await fn(); setError(r.error); router.refresh(); });
  const active = devices.filter((d) => !d.revoked_at);
  const revoked = devices.filter((d) => d.revoked_at);
  const layoutName = (id: string | null) => layouts.find((l) => l.id === id)?.name ?? `${layouts.find((l) => l.is_default)?.name ?? "Default"} (default)`;

  return (
    <div className="space-y-4">
      {error && <Alert tone="danger">{error}</Alert>}
      {canManage && <div className="flex flex-wrap justify-end gap-2">
        <Button variant="secondary" onClick={() => setDefaults(true)}><SlidersHorizontal className="h-4 w-4" />Settings for all devices</Button>
        <Button onClick={() => setPairing(true)}><Plus className="h-4 w-4" />Pair a display</Button>
      </div>}
      {active.length === 0 ? (
        <EmptyState icon={<MonitorSmartphone />} title="No displays paired">Pair a wall tablet or spare screen to show the family dashboard full-screen.</EmptyState>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {active.map((d) => {
            const online = d.last_seen_at && new Date(now).getTime() - new Date(d.last_seen_at).getTime() < ONLINE_MS;
            return (
              <li key={d.id}>
                <Card className="flex h-full flex-col gap-3 p-5">
                  <div className="flex items-start gap-3">
                    <MonitorSmartphone className="mt-1 h-5 w-5 text-accent" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-lg font-semibold">{d.name}{d.room && <span className="ml-2 text-sm font-normal text-muted">{d.room}</span>}</p>
                      <div className="mt-1 flex flex-wrap gap-1.5">
                        <Badge tone={online ? "ok" : "warning"}>{online ? "Online" : d.last_seen_at ? "Offline" : "Never connected"}</Badge>
                        <Badge>{layoutName(d.layout_id)}</Badge>
                        {d.allow_dropin && <Badge tone="warning">Drop in allowed</Badge>}
                        {d.allow_profile_switching ? <Badge tone="info">Profiles up to {ROLE_LABELS[d.max_profile_role as keyof typeof ROLE_LABELS]}</Badge> : <Badge>No profile switching</Badge>}
                      </div>
                      <p className="mt-2 flex flex-wrap gap-x-3 text-sm" data-testid="device-summary">
                        {d.battery_level != null && <span className="inline-flex items-center gap-1">{d.charging ? <BatteryCharging className="h-4 w-4 text-ok" /> : <BatteryMedium className="h-4 w-4" />}{d.battery_level}%</span>}
                        {d.volume_level != null && <span className="inline-flex items-center gap-1">{d.muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}{d.volume_level}%</span>}
                        {d.brightness != null && <span className="inline-flex items-center gap-1"><Gauge className="h-4 w-4" />{d.brightness}%</span>}
                        <span className="text-muted">{d.platform === "android" ? "Android app" : d.platform === "ios" ? "iPhone/iPad" : "Browser"}{d.os_name && ` · ${d.os_name} ${d.os_version ?? ""}`}</span>
                      </p>
                      <p className="mt-1 text-xs text-muted">{d.last_seen_at ? `Last seen ${new Date(d.last_seen_at).toLocaleString()}` : `Paired ${new Date(d.created_at).toLocaleString()}`}{d.app_version && ` · v${d.app_version}`}</p>
                    </div>
                  </div>
                  {canManage && (
                    <div className="mt-auto flex flex-wrap gap-2">
                      <Button size="sm" onClick={() => setControlling(d.id)}><Gauge className="h-4 w-4" />Control</Button>
                      <Button size="sm" variant="secondary" onClick={() => setEditing(d)}><SlidersHorizontal className="h-4 w-4" />Display settings</Button>
                      <Button size="sm" variant="secondary" onClick={() => run(() => requestRefresh(d.id))}><RefreshCw className="h-4 w-4" />Reload screen</Button>
                      <Button size="sm" variant="ghost" className="text-danger" onClick={() => { if (confirm(`Revoke “${d.name}”? It is signed out immediately and must be paired again.`)) run(() => revokeDevice(d.id)); }}><ShieldOff className="h-4 w-4" />Revoke</Button>
                    </div>
                  )}
                </Card>
              </li>
            );
          })}
        </ul>
      )}
      {revoked.length > 0 && (
        <details className="text-sm text-muted"><summary className="cursor-pointer">Revoked displays ({revoked.length})</summary>
          <ul className="mt-2 space-y-1">{revoked.map((d) => <li key={d.id}>{d.name} — revoked {new Date(d.revoked_at!).toLocaleString()}</li>)}</ul>
        </details>
      )}
      <Dialog open={pairing} onOpenChange={(o) => { setPairing(o); if (!o) router.refresh(); }}>
        {pairing && <PairDialog layouts={layouts} pairUrl={pairUrl} />}
      </Dialog>
      <Dialog open={control !== null} onOpenChange={(o) => !o && setControlling(null)}>
        {control && <RemoteControl key={control.id} d={control} householdPolicy={householdPolicy} commands={commands.filter((c) => c.device_id === control.id)} />}
      </Dialog>
      <Dialog open={defaults} onOpenChange={setDefaults}>
        {defaults && (
          <DialogContent title="Settings for all devices" description="Every device uses these unless it has its own settings (Control → This device's settings)." wide>
            <PolicyEditor initial={resolvePolicy(householdPolicy, {})} deviceId={null} onSaved={() => router.refresh()} />
          </DialogContent>
        )}
      </Dialog>
      <Dialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)}>
        {editing && <DeviceDialog device={editing} layouts={layouts} onDone={() => { setEditing(null); router.refresh(); }} />}
      </Dialog>
    </div>
  );
}

function PairDialog({ layouts, pairUrl }: { layouts: Layout[]; pairUrl: string }) {
  const [name, setName] = useState("");
  const [layoutId, setLayoutId] = useState("");
  const [result, setResult] = useState<{ code: string; expiresAt: string }>();
  const [err, setErr] = useState<string>();
  const [pending, start] = useTransition();
  const [left, setLeft] = useState(0);
  useEffect(() => {
    if (!result) return;
    const tick = () => setLeft(Math.max(0, Math.round((new Date(result.expiresAt).getTime() - Date.now()) / 1000)));
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [result]);
  return (
    <DialogContent title="Pair a display" description="Create a one-time code, then enter it on the display.">
      {!result ? (
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); start(async () => { const r = await createPairing(name, layoutId || null); if (r.error) setErr(r.error); else setResult({ code: r.code!, expiresAt: r.expiresAt! }); }); }}>
          {err && <Alert tone="danger">{err}</Alert>}
          <Field id="pair-name" label="Display name" hint="Where it hangs, e.g. “Kitchen”.">{(a) => <Input {...a} value={name} onChange={(e) => setName(e.target.value)} required maxLength={60} />}</Field>
          <Field id="pair-layout" label="Dashboard layout">{(a) => <Select {...a} value={layoutId} onChange={(e) => setLayoutId(e.target.value)}><option value="">Household default</option>{layouts.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</Select>}</Field>
          <div className="flex justify-end"><Button type="submit" disabled={pending}>Create code</Button></div>
        </form>
      ) : (
        <div className="space-y-4 text-center">
          <p className="text-muted">On the display, open</p>
          <p className="break-all font-mono text-lg font-semibold">{pairUrl}</p>
          <p className="text-muted">and enter</p>
          <p data-testid="pairing-code" className="font-mono text-5xl tracking-[0.2em]">{result.code.slice(0, 4)}-{result.code.slice(4)}</p>
          <p className={left > 0 ? "text-sm text-muted" : "text-sm font-semibold text-danger"}>{left > 0 ? `Expires in ${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}` : "Expired — close and create a new code."}</p>
          <p className="text-xs text-muted">The code works once. Close this window after the display shows the dashboard.</p>
        </div>
      )}
    </DialogContent>
  );
}

function DeviceDialog({ device, layouts, onDone }: { device: Device; layouts: Layout[]; onDone: () => void }) {
  const [name, setName] = useState(device.name);
  const [layoutId, setLayoutId] = useState(device.layout_id ?? "");
  const [allow, setAllow] = useState(device.allow_profile_switching);
  const [maxRole, setMaxRole] = useState(device.max_profile_role);
  const [intercomOn, setIntercomOn] = useState(device.intercom_enabled);
  const [dropin, setDropin] = useState(device.allow_dropin);
  const [s, setS] = useState<DeviceSettings>(device.settings);
  const [err, setErr] = useState<string>();
  const [pending, start] = useTransition();
  const set = <K extends keyof DeviceSettings>(k: K, v: DeviceSettings[K]) => setS({ ...s, [k]: v });
  const time = (k: "dimStart" | "dimEnd" | "sleepStart" | "sleepEnd", label: string) => (
    <Field id={`d-${k}`} label={label}>{(a) => <Input {...a} type="time" value={s[k] ?? ""} onChange={(e) => set(k, e.target.value || null)} />}</Field>
  );
  return (
    <DialogContent title={`${device.name} settings`} wide>
      <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); start(async () => { const r = await updateDevice(device.id, { name, layoutId: layoutId || null, allowProfileSwitching: allow, intercomEnabled: intercomOn, allowDropin: dropin, maxProfileRole: maxRole, settings: s }); if (r.error) setErr(r.error); else onDone(); }); }}>
        {err && <Alert tone="danger">{err}</Alert>}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="d-name" label="Name">{(a) => <Input {...a} value={name} onChange={(e) => setName(e.target.value)} required maxLength={60} />}</Field>
          <Field id="d-layout" label="Layout">{(a) => <Select {...a} value={layoutId} onChange={(e) => setLayoutId(e.target.value)}><option value="">Household default</option>{layouts.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</Select>}</Field>
        </div>
        <fieldset className="space-y-3"><legend className="mb-1 text-sm font-semibold">Profiles</legend>
          <Checkbox label="Let family members switch to their profile on this display (PIN required for adults)" checked={allow} onChange={(e) => setAllow(e.target.checked)} />
          {allow && <Field id="d-maxrole" label="Highest role allowed on this display" hint="A shared display can't be used to reach roles above this, even with a PIN.">{(a) => <Select {...a} value={maxRole} onChange={(e) => setMaxRole(e.target.value)}>{(["admin", "adult", "teen", "child", "guest"] as const).map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}</Select>}</Field>}
        </fieldset>
        <fieldset className="space-y-3"><legend className="mb-1 text-sm font-semibold">Intercom</legend>
          <Checkbox label="Use this display as an intercom room (announcements and calls)" checked={intercomOn} onChange={(e) => setIntercomOn(e.target.checked)} />
          {intercomOn && <Checkbox label="Allow adults to drop in (the microphone opens without anyone answering)" checked={dropin} onChange={(e) => setDropin(e.target.checked)} />}
        </fieldset>
        <fieldset className="space-y-3"><legend className="mb-1 text-sm font-semibold">Morning briefing</legend>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field id="d-brief" label="Show at" hint="Leave empty to show it only when someone taps Briefing.">{(a) => <Input {...a} type="time" value={s.briefingTime ?? ""} onChange={(e) => set("briefingTime", e.target.value || null)} />}</Field>
          </div>
          <Checkbox label="Read it aloud when it opens by itself" checked={s.briefingSpeak} onChange={(e) => set("briefingSpeak", e.target.checked)} />
        </fieldset>
        <fieldset className="space-y-3"><legend className="mb-1 text-sm font-semibold">Screen</legend>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field id="d-ss" label="Screensaver after" hint="Minutes idle; 0 turns it off.">{(a) => <Input {...a} type="number" min={0} max={240} value={s.screensaverAfterMinutes} onChange={(e) => set("screensaverAfterMinutes", Number(e.target.value))} />}</Field>
            {time("dimStart", "Dim from")}
            {time("dimEnd", "Dim until")}
            <Field id="d-dimlevel" label="Dim amount">{(a) => <Select {...a} value={String(s.dimLevel)} onChange={(e) => set("dimLevel", Number(e.target.value))}>{[0.3, 0.45, 0.6, 0.75, 0.85].map((v) => <option key={v} value={v}>{Math.round(v * 100)}%</option>)}</Select>}</Field>
            {time("sleepStart", "Screen off from")}
            {time("sleepEnd", "Screen off until")}
          </div>
          <Checkbox label="Show today's events on the screensaver" checked={s.screensaverShowsEvents} onChange={(e) => set("screensaverShowsEvents", e.target.checked)} />
          <div className="flex flex-wrap items-end gap-4">
            <Checkbox label="Photo frame: show family photos instead of the clock" checked={s.screensaverPhotos} onChange={(e) => set("screensaverPhotos", e.target.checked)} />
            <Field id="d-photosec" label="Seconds per photo">{(a) => <Input {...a} type="number" min={5} max={600} value={s.photoSeconds} onChange={(e) => set("photoSeconds", Number(e.target.value))} />}</Field>
          </div>
          <Checkbox label="Keep the screen awake (where the browser allows it)" checked={s.keepAwake} onChange={(e) => set("keepAwake", e.target.checked)} />
          <Checkbox label="Shift content slightly over time to prevent burn-in" checked={s.burnInShift} onChange={(e) => set("burnInShift", e.target.checked)} />
        </fieldset>
        <div className="flex justify-end"><Button type="submit" disabled={pending}>Save</Button></div>
      </form>
    </DialogContent>
  );
}
