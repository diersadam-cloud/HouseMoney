"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { BatteryCharging, BatteryMedium, Bell, Bluetooth, Moon, Plus, Power, RefreshCw, RotateCcw, Sun, Volume2, VolumeX, X, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Alert, Badge } from "@/components/ui/badge";
import { DialogContent } from "@/components/ui/dialog";
import { Checkbox, Field, Input, Select } from "@/components/ui/field";
import { applyDeviceToAll, saveDevicePolicy, sendCommand, setDeviceRoom } from "@/modules/devices/actions";
import { fullyRemoteCommand, removeFullyRemote, saveFullyRemote } from "@/modules/devices/fully-actions";
import { CAPABILITIES, resolvePolicy, type Capability, type DevicePolicy } from "@/lib/devices/policy";
import { cn } from "@/lib/utils";

export interface ManagedDevice {
  id: string; name: string; room: string | null; platform: string | null; os_name: string | null; os_version: string | null; model: string | null; app_version: string | null;
  battery_level: number | null; charging: boolean | null; volume_level: number | null; muted: boolean | null; brightness: number | null;
  audio_output: string | null; audio_devices: { name: string; type: string; connected: boolean }[]; capabilities: Partial<Record<Capability, boolean>>;
  reported_at: string | null; last_sync_at: string | null; last_seen_at: string | null; policy: Partial<DevicePolicy>;
  clock_skew_ms: number | null; ip_address: string | null; browser: string | null; screen_on: boolean | null;
  remote: { base_url: string; auth_kind: string; last_status: string | null; last_info: Record<string, unknown>; last_checked_at: string | null; last_error: string | null } | null;
}
export interface CommandRow { id: string; device_id: string; kind: string; payload: Record<string, unknown>; status: string; result: Record<string, unknown> | null; created_at: string }

const KIND_LABEL: Record<string, string> = { set_volume: "Set volume", mute: "Mute", unmute: "Unmute", set_brightness: "Set brightness", test_sound: "Test sound", speak: "Speak", wake: "Wake screen", sleep: "Screen off", restart_app: "Restart browser", reboot: "Reboot tablet", reload: "Reload", apply_policy: "Apply settings", exit_kiosk: "Exit kiosk" };
const BROWSER: Record<string, string> = { fully: "Fully Kiosk Browser", "android-app": "Family Hub Android app", browser: "Web browser" };
const skew = (ms: number | null) => (ms == null ? null : Math.abs(ms) < 2000 ? "in sync with the server" : `${Math.round(Math.abs(ms) / 1000)} s ${ms > 0 ? "ahead of" : "behind"} the server (on-screen times are corrected)`);
const ago = (iso: string | null) => {
  if (!iso) return "never";
  const s = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  return s < 90 ? "just now" : s < 3600 ? `${Math.round(s / 60)} min ago` : s < 86400 ? `${Math.round(s / 3600)} h ago` : new Date(iso).toLocaleString();
};

/** Telemetry exactly as the device reported it; anything it can't report says so. */
export function DeviceStatus({ d }: { d: ManagedDevice }) {
  const caps = d.capabilities ?? {};
  const unknown = <span className="text-muted">Not reported</span>;
  return (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm" data-testid="device-status">
      <dt className="text-muted">Battery</dt>
      <dd>{d.battery_level != null ? <span className="inline-flex items-center gap-1">{d.charging ? <BatteryCharging className="h-4 w-4 text-ok" /> : <BatteryMedium className="h-4 w-4" />}{d.battery_level}%{d.charging ? " · charging" : ""}</span> : unknown}</dd>
      <dt className="text-muted">Volume</dt>
      <dd>{d.volume_level != null ? <span className="inline-flex items-center gap-1">{d.muted ? <VolumeX className="h-4 w-4 text-warning" /> : <Volume2 className="h-4 w-4" />}{d.volume_level}%{d.muted ? " · muted" : ""}</span> : unknown}</dd>
      <dt className="text-muted">Brightness</dt>
      <dd>{d.brightness != null ? `${d.brightness}%` : unknown}</dd>
      <dt className="text-muted">Sound plays on</dt>
      <dd>{d.audio_output ?? unknown}</dd>
      <dt className="text-muted">System</dt>
      <dd>{[d.os_name, d.os_version].filter(Boolean).join(" ") || unknown}{d.model && ` · ${d.model}`}</dd>
      <dt className="text-muted">Runs in</dt>
      <dd>{d.browser ? BROWSER[d.browser] ?? d.browser : d.platform === "ios" ? "iPhone/iPad" : "Browser"}{d.app_version && ` · Family Hub v${d.app_version}`}</dd>
      <dt className="text-muted">Screen</dt>
      <dd>{d.screen_on == null ? unknown : d.screen_on ? "On" : "Off"}</dd>
      <dt className="text-muted">Network address</dt>
      <dd>{d.ip_address ?? unknown}</dd>
      <dt className="text-muted">Clock</dt>
      <dd>{skew(d.clock_skew_ms) ?? unknown}</dd>
      <dt className="text-muted">Last sync</dt>
      <dd>{ago(d.last_sync_at ?? d.last_seen_at)}</dd>
      {d.audio_devices?.length > 0 && <>
        <dt className="text-muted">Bluetooth audio</dt>
        <dd>{d.audio_devices.map((a) => <span key={a.name} className="mr-2 inline-flex items-center gap-1"><Bluetooth className="h-3.5 w-3.5" />{a.name}{a.connected ? "" : " (disconnected)"}</span>)}</dd>
      </>}
      <dt className="col-span-2 mt-2 text-muted">What this device supports</dt>
      <dd className="col-span-2 flex flex-wrap gap-1">
        {(Object.keys(CAPABILITIES) as Capability[]).map((k) => (
          <Badge key={k} tone={caps[k] ? "ok" : "neutral"} className={caps[k] ? "" : "line-through opacity-70"}>{CAPABILITIES[k]}{caps[k] ? "" : " — not supported"}</Badge>
        ))}
      </dd>
    </dl>
  );
}

function Pct({ id, label, value, onChange, hint }: { id: string; label: string; value: number; onChange: (n: number) => void; hint?: string }) {
  return (
    <Field id={id} label={`${label}: ${value}%`} hint={hint}>{(a) => <input {...a} type="range" min={0} max={100} step={1} value={value} onChange={(e) => onChange(Number(e.target.value))} className="h-11 w-full accent-[var(--accent)]" />}</Field>
  );
}

/** Edits one policy (household default or a device's own settings). */
export function PolicyEditor({ initial, inherited, deviceId, onSaved }: { initial: DevicePolicy; inherited?: Partial<Record<keyof DevicePolicy, boolean>>; deviceId: string | null; onSaved: () => void }) {
  const [p, setP] = useState<DevicePolicy>(initial);
  const [own, setOwn] = useState<Record<keyof DevicePolicy, boolean>>({ volume: !inherited?.volume, screen: !inherited?.screen, kiosk: !inherited?.kiosk, audio: !inherited?.audio, announcements: !inherited?.announcements });
  const [msg, setMsg] = useState<{ tone: "ok" | "danger"; text: string }>();
  const [pending, start] = useTransition();
  const v = p.volume, s = p.screen, k = p.kiosk, an = p.announcements;
  const set = <K extends keyof DevicePolicy>(key: K, patch: Partial<DevicePolicy[K]>) => setP({ ...p, [key]: { ...p[key], ...patch } });
  const section = (key: keyof DevicePolicy, title: string, body: React.ReactNode) => (
    <fieldset className="space-y-3 rounded-2xl border border-line p-4">
      <legend className="px-1 font-semibold">{title}</legend>
      {deviceId && <Checkbox label="Use the household default for this device" checked={!own[key]} onChange={(e) => setOwn({ ...own, [key]: !e.target.checked })} />}
      {(!deviceId || own[key]) && body}
    </fieldset>
  );
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); start(async () => {
      const patch = Object.fromEntries((["volume", "screen", "kiosk", "audio", "announcements"] as const).map((key) => [key, deviceId && !own[key] ? null : p[key]]));
      const r = await saveDevicePolicy(deviceId, patch);
      setMsg(r.error ? { tone: "danger", text: r.error } : { tone: "ok", text: deviceId ? "Saved. The device applies it within a few seconds." : "Saved for every device that follows the household default." });
      if (!r.error) onSaved();
    }); }}>
      {section("volume", "Volume", <>
        <Pct id={`${deviceId}-vl`} label="Normal volume" value={v.level} onChange={(n) => set("volume", { level: n })} />
        <div className="grid gap-3 sm:grid-cols-2">
          <Pct id={`${deviceId}-vmin`} label="Never below" value={v.min} onChange={(n) => set("volume", { min: n })} />
          <Pct id={`${deviceId}-vmax`} label="Never above" value={v.max} onChange={(n) => set("volume", { max: n })} />
        </div>
        <Checkbox label="Muted" checked={v.muted} onChange={(e) => set("volume", { muted: e.target.checked })} />
        <Checkbox label="Hold this volume (undo changes made with the tablet's buttons)" checked={v.lockButtons} onChange={(e) => set("volume", { lockButtons: e.target.checked })} />
        <Checkbox label="Quieter at night" checked={v.night.enabled} onChange={(e) => set("volume", { night: { ...v.night, enabled: e.target.checked } })} />
        {v.night.enabled && <div className="grid gap-3 sm:grid-cols-3">
          <Pct id={`${deviceId}-vn`} label="Night volume" value={v.night.level} onChange={(n) => set("volume", { night: { ...v.night, level: n } })} />
          <Field id={`${deviceId}-vns`} label="From">{(a) => <Input {...a} type="time" value={v.night.start} onChange={(e) => set("volume", { night: { ...v.night, start: e.target.value } })} />}</Field>
          <Field id={`${deviceId}-vne`} label="Until">{(a) => <Input {...a} type="time" value={v.night.end} onChange={(e) => set("volume", { night: { ...v.night, end: e.target.value } })} />}</Field>
        </div>}
        <div>
          <p className="mb-1 text-sm font-semibold">Scheduled changes</p>
          <ul className="space-y-2">{v.schedule.map((x, i) => (
            <li key={i} className="flex items-center gap-2">
              <Input aria-label={`Change ${i + 1} time`} type="time" value={x.time} onChange={(e) => set("volume", { schedule: v.schedule.map((y, j) => (j === i ? { ...y, time: e.target.value } : y)) })} className="w-32" />
              <Input aria-label={`Change ${i + 1} volume`} type="number" min={0} max={100} value={x.level} onChange={(e) => set("volume", { schedule: v.schedule.map((y, j) => (j === i ? { ...y, level: Number(e.target.value) } : y)) })} className="w-24" />
              <span className="text-sm text-muted">%</span>
              <button type="button" aria-label={`Remove change ${i + 1}`} onClick={() => set("volume", { schedule: v.schedule.filter((_, j) => j !== i) })} className="flex h-10 w-10 items-center justify-center rounded-xl hover:bg-ink/5"><X className="h-4 w-4" /></button>
            </li>
          ))}</ul>
          {v.schedule.length < 8 && <Button type="button" size="sm" variant="ghost" onClick={() => set("volume", { schedule: [...v.schedule, { time: "07:00", level: v.level }] })}><Plus className="h-4 w-4" />Add a scheduled change</Button>}
        </div>
        <Checkbox label="Use a set volume for announcements (the previous volume is restored afterwards)" checked={v.announcementLevel != null} onChange={(e) => set("volume", { announcementLevel: e.target.checked ? 70 : null })} />
        {v.announcementLevel != null && <Pct id={`${deviceId}-va`} label="Announcement volume" value={v.announcementLevel} onChange={(n) => set("volume", { announcementLevel: n })} />}
      </>)}
      {section("screen", "Screen", <>
        <Pct id={`${deviceId}-sb`} label="Brightness" value={s.brightness} onChange={(n) => set("screen", { brightness: n })} />
        <Checkbox label="Lock brightness (needs Device Owner kiosk mode)" checked={s.lockBrightness} onChange={(e) => set("screen", { lockBrightness: e.target.checked })} />
        <Checkbox label="Keep the screen always on" checked={s.alwaysOn} onChange={(e) => set("screen", { alwaysOn: e.target.checked })} />
        <Checkbox label="Wake the screen for announcements" checked={s.wakeForAnnouncements} onChange={(e) => set("screen", { wakeForAnnouncements: e.target.checked })} />
        <Checkbox label="Night display: dimmer, warmer screen" checked={s.night.enabled} onChange={(e) => set("screen", { night: { ...s.night, enabled: e.target.checked } })} />
        {s.night.enabled && <div className="grid gap-3 sm:grid-cols-3">
          <Pct id={`${deviceId}-sn`} label="Night brightness" value={s.night.brightness} onChange={(n) => set("screen", { night: { ...s.night, brightness: n } })} />
          <Field id={`${deviceId}-sns`} label="From">{(a) => <Input {...a} type="time" value={s.night.start} onChange={(e) => set("screen", { night: { ...s.night, start: e.target.value } })} />}</Field>
          <Field id={`${deviceId}-sne`} label="Until">{(a) => <Input {...a} type="time" value={s.night.end} onChange={(e) => set("screen", { night: { ...s.night, end: e.target.value } })} />}</Field>
          <Checkbox label="Warm colours at night" checked={s.night.warm} onChange={(e) => set("screen", { night: { ...s.night, warm: e.target.checked } })} />
        </div>}
        <p className="text-xs text-muted">Screensaver, dimming and screen-off times are under Display settings.</p>
      </>)}
      {section("kiosk", "Kiosk mode (Android app)", <>
        <Checkbox label="Pin Family Hub so people can't leave it" checked={k.enabled} onChange={(e) => set("kiosk", { enabled: e.target.checked })} />
        {k.enabled && <div className="space-y-2 pl-2">
          <Checkbox label="Start Family Hub when the tablet turns on" checked={k.autoLaunch} onChange={(e) => set("kiosk", { autoLaunch: e.target.checked })} />
          <Checkbox label="Block the notification shade (Device Owner)" checked={k.blockStatusBar} onChange={(e) => set("kiosk", { blockStatusBar: e.target.checked })} />
          <Checkbox label="Block Android settings (Device Owner)" checked={k.blockSettings} onChange={(e) => set("kiosk", { blockSettings: e.target.checked })} />
          <Checkbox label="Block installing apps (Device Owner)" checked={k.blockInstalls} onChange={(e) => set("kiosk", { blockInstalls: e.target.checked })} />
        </div>}
        <p className="text-xs text-muted">Leaving kiosk mode on the tablet needs an administrator&apos;s PIN. See KIOSK_SETUP.md for Device Owner setup and emergency recovery.</p>
      </>)}
      {section("audio", "Speaker", <>
        <Field id={`${deviceId}-ao`} label="Preferred speaker" optional hint="Part of the Bluetooth speaker's name, e.g. JBL. Administrators are notified if the tablet plays through something else for more than 15 minutes. Android reconnects paired speakers and falls back to the built-in speaker by itself.">{(a) => <Input {...a} value={p.audio.preferredOutput ?? ""} onChange={(e) => set("audio", { preferredOutput: e.target.value || null })} maxLength={80} />}</Field>
      </>)}
      {section("announcements", "Announcements", <>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field id={`${deviceId}-ar`} label="Speech speed">{(a) => <Select {...a} value={an.rate} onChange={(e) => set("announcements", { rate: Number(e.target.value) })}>{[0.75, 0.9, 1, 1.15, 1.3].map((r) => <option key={r} value={r}>{r === 1 ? "Normal" : r < 1 ? `Slower (${r}×)` : `Faster (${r}×)`}</option>)}</Select>}</Field>
          <Field id={`${deviceId}-aqs`} label="Quiet from" hint="Only urgent ones play.">{(a) => <Input {...a} type="time" value={an.quietStart ?? ""} onChange={(e) => set("announcements", { quietStart: e.target.value || null })} />}</Field>
          <Field id={`${deviceId}-aqe`} label="Quiet until">{(a) => <Input {...a} type="time" value={an.quietEnd ?? ""} onChange={(e) => set("announcements", { quietEnd: e.target.value || null })} />}</Field>
        </div>
        <Field id={`${deviceId}-av`} label="Voice" optional hint="The voice's name as the tablet lists it; empty uses the tablet's default.">{(a) => <Input {...a} value={an.voice ?? ""} onChange={(e) => set("announcements", { voice: e.target.value || null })} maxLength={120} />}</Field>
        <Checkbox label="Play a chime first" checked={an.chime} onChange={(e) => set("announcements", { chime: e.target.checked })} />
      </>)}
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      <div className="flex justify-end"><Button type="submit" disabled={pending}>Save</Button></div>
    </form>
  );
}

/** Live controls, status, command history and per-device settings for one device. */
export function RemoteControl({ d, householdPolicy, commands }: { d: ManagedDevice; householdPolicy: Partial<DevicePolicy>; commands: CommandRow[] }) {
  const router = useRouter();
  const [room, setRoom] = useState(d.room ?? "");
  const [vol, setVol] = useState(d.volume_level ?? resolvePolicy(householdPolicy, d.policy).volume.level);
  const [bright, setBright] = useState(d.brightness ?? 70);
  const [text, setText] = useState("");
  const [msg, setMsg] = useState<{ tone: "ok" | "danger" | "info"; text: string }>();
  const [pending, start] = useTransition();
  const caps = d.capabilities ?? {};
  const cmd = (kind: Parameters<typeof sendCommand>[1], payload: Record<string, unknown> = {}) => start(async () => {
    const r = await sendCommand([d.id], kind, payload);
    setMsg(r.error ? { tone: "danger", text: r.error } : { tone: "info", text: `${KIND_LABEL[kind]} sent. Its result appears below when the device answers.` });
    router.refresh();
  });
  const effective = resolvePolicy(householdPolicy, d.policy);
  const inherited = { volume: !d.policy?.volume, screen: !d.policy?.screen, kiosk: !d.policy?.kiosk, audio: !d.policy?.audio, announcements: !d.policy?.announcements };
  return (
    <DialogContent title={`${d.name}`} description={d.room ? `Room: ${d.room}` : undefined} wide>
      <div className="space-y-6">
        {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
        <section className="grid gap-4 lg:grid-cols-2">
          <DeviceStatus d={d} />
          <div className="space-y-3">
            <div className="flex items-end gap-2">
              <Field id="dc-room" label="Room" className="flex-1">{(a) => <Input {...a} value={room} onChange={(e) => setRoom(e.target.value)} maxLength={40} placeholder="Kitchen" />}</Field>
              <Button variant="secondary" disabled={pending} onClick={() => start(async () => { const r = await setDeviceRoom(d.id, room); setMsg(r.error ? { tone: "danger", text: r.error } : { tone: "ok", text: "Room saved." }); router.refresh(); })}>Save room</Button>
            </div>
            <div className={cn("space-y-2 rounded-2xl border border-line p-3", !caps.volume && "opacity-60")}>
              <Pct id="dc-vol" label="Set volume now" value={vol} onChange={setVol} hint={caps.volume ? `Allowed range ${effective.volume.min}–${effective.volume.max}%; the device reports the level it actually reached.` : "Not supported here. Use Fully Kiosk Browser (JavaScript Interface on) or the Family Hub Android app."} />
              <div className="flex flex-wrap gap-2">
                <Button size="sm" disabled={pending || !caps.volume} onClick={() => cmd("set_volume", { level: vol })}>Set volume</Button>
                <Button size="sm" variant="secondary" disabled={pending || !caps.mute} onClick={() => cmd("mute")}><VolumeX className="h-4 w-4" />Mute</Button>
                <Button size="sm" variant="secondary" disabled={pending || !caps.mute} onClick={() => cmd("unmute")}><Volume2 className="h-4 w-4" />Unmute</Button>
              </div>
            </div>
            <div className={cn("space-y-2 rounded-2xl border border-line p-3", !caps.brightness && "opacity-60")}>
              <Pct id="dc-bright" label="Set brightness now" value={bright} onChange={setBright} hint={caps.brightness ? undefined : "Not supported here. Use Fully Kiosk Browser (JavaScript Interface on) or the Family Hub Android app."} />
              <div className="flex flex-wrap gap-2">
                <Button size="sm" disabled={pending || !caps.brightness} onClick={() => cmd("set_brightness", { level: bright })}><Sun className="h-4 w-4" />Set brightness</Button>
                <Button size="sm" variant="secondary" disabled={pending || !caps.wake} onClick={() => cmd("wake")}><Zap className="h-4 w-4" />Wake screen</Button>
                <Button size="sm" variant="secondary" disabled={pending || !caps.sleep} onClick={() => cmd("sleep")}><Moon className="h-4 w-4" />Screen off</Button>
                <Button size="sm" variant="secondary" disabled={pending} onClick={() => cmd("reload")}><RefreshCw className="h-4 w-4" />Reload</Button>
                <Button size="sm" variant="secondary" disabled={pending || !caps.restartApp} onClick={() => cmd("restart_app")}><RotateCcw className="h-4 w-4" />Restart browser</Button>
                <Button size="sm" variant="ghost" className="text-danger" disabled={pending || d.browser !== "fully"} onClick={() => { if (confirm(`Reboot ${d.name}? Fully can only reboot rooted, provisioned tablets.`)) cmd("reboot"); }}><Power className="h-4 w-4" />Reboot</Button>
              </div>
            </div>
            <div className="space-y-2 rounded-2xl border border-line p-3">
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="secondary" disabled={pending || !caps.tts} onClick={() => cmd("test_sound")}><Bell className="h-4 w-4" />Send test sound</Button>
              </div>
              <div className="flex gap-2">
                <Input aria-label="Say on this device" value={text} onChange={(e) => setText(e.target.value)} maxLength={500} placeholder="Say something on this device" />
                <Button size="sm" disabled={pending || !text.trim() || !caps.tts} onClick={() => { cmd("speak", { text }); setText(""); }}>Speak</Button>
              </div>
            </div>
          </div>
        </section>
        <FullyRemote d={d} />
        <section>
          <h3 className="mb-2 font-semibold">Recent commands</h3>
          {commands.length === 0 ? <p className="text-sm text-muted">None yet.</p> : (
            <ul className="divide-y divide-line text-sm" data-testid="command-history">{commands.slice(0, 10).map((c) => (
              <li key={c.id} className="flex flex-wrap items-center gap-2 py-1.5">
                <span className="font-semibold">{KIND_LABEL[c.kind] ?? c.kind}{c.payload?.level != null && ` ${String(c.payload.level)}%`}</span>
                <Badge tone={c.status === "done" ? "ok" : c.status === "failed" ? "danger" : c.status === "unsupported" ? "warning" : "neutral"}>{c.status === "pending" ? "waiting for device" : c.status}</Badge>
                <span className="text-muted">{c.result?.volume != null && `device reports volume ${String(c.result.volume)}%${c.result.muted ? " (muted)" : ""}`}{typeof c.result?.reason === "string" && c.result.reason}{typeof c.result?.error === "string" && c.result.error}</span>
                <span className="ml-auto text-xs text-muted">{ago(c.created_at)}</span>
              </li>
            ))}</ul>
          )}
        </section>
        <section>
          <h3 className="mb-2 font-semibold">This device&apos;s settings</h3>
          <PolicyEditor initial={effective} inherited={inherited} deviceId={d.id} onSaved={() => router.refresh()} />
          <div className="mt-3 flex justify-end">
            <Button variant="ghost" disabled={pending} onClick={() => { if (confirm(`Use ${d.name}'s settings for every device? Other devices' own settings are replaced.`)) start(async () => { const r = await applyDeviceToAll(d.id); setMsg(r.error ? { tone: "danger", text: r.error } : { tone: "ok", text: "Applied to every device." }); router.refresh(); }); }}>
              Apply these settings to all devices
            </Button>
          </div>
        </section>
      </div>
    </DialogContent>
  );
}

/**
 * Server → tablet control through Fully Kiosk's Remote Admin (port 2323). Works when the page is frozen or
 * the screen is off, and gives an independent reachability check.
 */
function FullyRemote({ d }: { d: ManagedDevice }) {
  const router = useRouter();
  const [editing, setEditing] = useState(!d.remote);
  const [url, setUrl] = useState(d.remote?.base_url ?? (d.ip_address ? `http://${d.ip_address}:2323` : ""));
  const [kind, setKind] = useState<"token" | "password">((d.remote?.auth_kind as "token" | "password") ?? "token");
  const [secret, setSecret] = useState("");
  const [msg, setMsg] = useState<{ tone: "ok" | "danger"; text: string }>();
  const [pending, start] = useTransition();
  const act = (fn: () => Promise<{ error?: string; message?: string }>, after?: () => void) => start(async () => {
    const r = await fn();
    setMsg(r.error ? { tone: "danger", text: r.error } : { tone: "ok", text: r.message ?? "Done." });
    if (!r.error) after?.();
    router.refresh();
  });
  const info = d.remote?.last_info ?? {};
  const shown = ["batteryLevel", "isPlugged", "screenOn", "isScreenOn", "screenBrightness", "appVersionName", "deviceModel", "androidVersion", "ip4", "kioskLocked", "isInForeground", "startUrl", "currentPage"].filter((k) => info[k] !== undefined);
  return (
    <section className="space-y-3 rounded-2xl border border-line p-4" data-testid="fully-remote">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="font-semibold">Fully Kiosk Remote Admin</h3>
        {d.remote && <Badge tone={d.remote.last_status === "ok" ? "ok" : d.remote.last_status ? "danger" : "neutral"}>{d.remote.last_status === "ok" ? "Reachable" : d.remote.last_status === "auth_failed" ? "Wrong token/password" : d.remote.last_status === "unreachable" ? "Not reachable" : d.remote.last_status ?? "Not checked yet"}</Badge>}
        {d.remote?.last_checked_at && <span className="text-xs text-muted">checked {ago(d.remote.last_checked_at)}</span>}
      </div>
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      {d.remote?.last_error && d.remote.last_status !== "ok" && <p className="text-sm text-danger">{d.remote.last_error}</p>}
      {editing ? (
        <form className="grid gap-2 sm:grid-cols-3" onSubmit={(e) => { e.preventDefault(); act(() => saveFullyRemote(d.id, { baseUrl: url, authKind: kind, secret }), () => { setEditing(false); setSecret(""); }); }}>
          <Field id={`fr-url-${d.id}`} label="Tablet address">{(a) => <Input {...a} value={url} onChange={(e) => setUrl(e.target.value)} placeholder="http://192.168.1.31:2323" required />}</Field>
          <Field id={`fr-kind-${d.id}`} label="Sign in with">{(a) => <Select {...a} value={kind} onChange={(e) => setKind(e.target.value as "token" | "password")}><option value="token">API token (Fully 62+)</option><option value="password">Remote Admin password</option></Select>}</Field>
          <Field id={`fr-secret-${d.id}`} label={kind === "token" ? "API token" : "Password"}>{(a) => <Input {...a} type="password" value={secret} onChange={(e) => setSecret(e.target.value)} autoComplete="off" required />}</Field>
          <div className="flex gap-2 sm:col-span-3">
            <Button type="submit" size="sm" disabled={pending}>{pending ? "Checking…" : "Connect"}</Button>
            {d.remote && <Button size="sm" variant="secondary" onClick={() => setEditing(false)}>Cancel</Button>}
          </div>
          <p className="text-xs text-muted sm:col-span-3">In Fully: Settings → Remote Administration → enable <em>Remote Admin</em> and <em>Remote Admin from Local Network</em>, then create an API token (or set a password). Stored encrypted; never shown again.</p>
        </form>
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" disabled={pending} onClick={() => act(() => fullyRemoteCommand(d.id, "getDeviceInfo"))}><RefreshCw className="h-4 w-4" />Check now</Button>
            <Button size="sm" variant="secondary" disabled={pending} onClick={() => act(() => fullyRemoteCommand(d.id, "screenOn"))}><Zap className="h-4 w-4" />Screen on</Button>
            <Button size="sm" variant="secondary" disabled={pending} onClick={() => act(() => fullyRemoteCommand(d.id, "screenOff"))}><Moon className="h-4 w-4" />Screen off</Button>
            <Button size="sm" variant="secondary" disabled={pending} onClick={() => act(() => fullyRemoteCommand(d.id, "loadStartUrl"))}><RefreshCw className="h-4 w-4" />Reload start page</Button>
            <Button size="sm" variant="secondary" disabled={pending} onClick={() => act(() => fullyRemoteCommand(d.id, "restartApp"))}><RotateCcw className="h-4 w-4" />Restart Fully</Button>
            <Button size="sm" variant="ghost" className="text-danger" disabled={pending} onClick={() => { if (confirm(`Reboot ${d.name}? This works only on rooted, provisioned tablets.`)) act(() => fullyRemoteCommand(d.id, "rebootDevice")); }}><Power className="h-4 w-4" />Reboot tablet</Button>
            <Button size="sm" variant="ghost" disabled={pending} onClick={() => setEditing(true)}>Change</Button>
            <Button size="sm" variant="ghost" disabled={pending} onClick={() => { if (confirm("Remove Fully Remote Admin access for this display?")) act(() => removeFullyRemote(d.id)); }}><X className="h-4 w-4" />Remove</Button>
          </div>
          {shown.length > 0 && (
            <dl className="grid grid-cols-2 gap-x-4 text-sm sm:grid-cols-3">{shown.map((k) => <div key={k}><dt className="text-xs text-muted">{k}</dt><dd>{String(info[k])}</dd></div>)}</dl>
          )}
        </>
      )}
    </section>
  );
}
