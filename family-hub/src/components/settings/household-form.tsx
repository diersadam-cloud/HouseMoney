"use client";
import { useActionState, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input, Select, Checkbox } from "@/components/ui/field";
import { Alert } from "@/components/ui/badge";
import { saveBasics, saveLocation, saveSettings } from "@/modules/household/actions";
import { THEME_PRESETS } from "@/lib/theme/seasons";
import { ACCENTS, BACKGROUNDS, type HouseholdSettings } from "@/lib/settings";
import { cn } from "@/lib/utils";
import type { Household } from "@/lib/session";

export function HouseholdForms({ household, settings, timezones }: { household: Household; settings: HouseholdSettings; timezones: string[] }) {
  return (
    <div className="space-y-6">
      <Basics household={household} timezones={timezones} />
      <Location household={household} />
      <Appearance settings={settings} />
    </div>
  );
}

function Basics({ household, timezones }: { household: Household; timezones: string[] }) {
  const [state, action, pending] = useActionState(saveBasics, null);
  return (
    <Card className="p-6">
      <h2 className="mb-4 text-xl">Household</h2>
      <form action={action} className="space-y-4">
        {state?.error && <Alert tone="danger">{state.error}</Alert>}
        {state?.ok && <Alert tone="ok">Saved.</Alert>}
        <div className="grid gap-4 sm:grid-cols-3">
          <Field id="name" label="Name" error={state?.fieldErrors?.name}>{(a) => <Input {...a} name="name" defaultValue={household.name} />}</Field>
          <Field id="timezone" label="Time zone">{(a) => <Select {...a} name="timezone" defaultValue={household.timezone}>{timezones.map((t) => <option key={t} value={t}>{t.replaceAll("_", " ")}</option>)}</Select>}</Field>
          <Field id="units" label="Units">{(a) => <Select {...a} name="units" defaultValue={household.units}><option value="imperial">Imperial</option><option value="metric">Metric</option></Select>}</Field>
        </div>
        <div className="flex justify-end"><Button type="submit" disabled={pending}>Save</Button></div>
      </form>
    </Card>
  );
}

function Location({ household }: { household: Household }) {
  const [state, action, pending] = useActionState(saveLocation, null);
  return (
    <Card className="p-6">
      <h2 className="mb-1 text-xl">Location</h2>
      <p className="mb-4 text-sm text-muted">The address is for your own records. Weather comes from Home Assistant. Latitude is optional and only decides which seasons the seasonal look follows (northern or southern hemisphere).</p>
      <form action={action} className="space-y-4">
        {state?.error && <Alert tone="danger">{state.error}</Alert>}
        {state?.message && <Alert tone="ok">{state.message}</Alert>}
        <div className="grid gap-4 sm:grid-cols-4">
          <Field id="city" label="City">{(a) => <Input {...a} name="city" defaultValue={household.city ?? ""} />}</Field>
          <Field id="region" label="State / region">{(a) => <Input {...a} name="region" defaultValue={household.region ?? ""} />}</Field>
          <Field id="postalCode" label="Postal code">{(a) => <Input {...a} name="postalCode" defaultValue={household.postal_code ?? ""} />}</Field>
          <Field id="country" label="Country" error={state?.fieldErrors?.country}>{(a) => <Input {...a} name="country" defaultValue={household.country ?? ""} maxLength={2} />}</Field>
        </div>
        <Field id="addressLine" label="Street address" optional>{(a) => <Input {...a} name="addressLine" defaultValue={household.address_line ?? ""} />}</Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="latitude" label="Latitude" optional hint="e.g. 40.71; negative in the southern hemisphere" error={state?.fieldErrors?.latitude}>{(a) => <Input {...a} name="latitude" inputMode="decimal" defaultValue={household.latitude ?? ""} />}</Field>
          <Field id="longitude" label="Longitude" optional error={state?.fieldErrors?.longitude}>{(a) => <Input {...a} name="longitude" inputMode="decimal" defaultValue={household.longitude ?? ""} />}</Field>
        </div>
        <div className="flex justify-end"><Button type="submit" disabled={pending}>Save location</Button></div>
      </form>
    </Card>
  );
}

function Appearance({ settings }: { settings: HouseholdSettings }) {
  const [a, setA] = useState(settings.appearance);
  const [q, setQ] = useState(settings.quietHours);
  const [c, setC] = useState(settings.calendar);
  const [currency, setCurrency] = useState(settings.currency);
  const [msg, setMsg] = useState<{ tone: "ok" | "danger"; text: string }>();
  const [pending, start] = useTransition();
  const preview = (k: string, v: string) => document.documentElement.style.setProperty(k, v);
  return (
    <Card className="p-6">
      <h2 className="mb-4 text-xl">Look &amp; rhythms</h2>
      {msg && <Alert tone={msg.tone} className="mb-4">{msg.text}</Alert>}
      <div className="space-y-6">
        <fieldset><legend className="mb-2 text-sm font-semibold">Themes</legend>
          <div className="flex flex-wrap gap-2">{THEME_PRESETS.map((t) => (
            <button key={t.name} type="button" aria-pressed={a.accent === t.accent && a.background === t.background && a.mode === t.mode}
              onClick={() => { setA({ ...a, accent: t.accent, background: t.background, mode: t.mode }); preview("--accent", t.accent); preview("--bg", t.background); }}
              className={cn("flex h-11 items-center gap-2 rounded-full border-2 pl-1.5 pr-3 text-sm", a.accent === t.accent && a.background === t.background && a.mode === t.mode ? "border-ink" : "border-line")}>
              <span className="flex h-7 w-7 overflow-hidden rounded-full border border-line"><span className="w-1/2" style={{ backgroundColor: t.accent }} /><span className="w-1/2" style={{ backgroundColor: t.mode === "dark" ? "#1f1d1a" : t.background }} /></span>{t.name}
            </button>
          ))}</div>
        </fieldset>
        <fieldset><legend className="mb-2 text-sm font-semibold">Accent</legend>
          <div className="flex flex-wrap gap-2">{ACCENTS.map((x) => <button key={x.value} type="button" aria-pressed={a.accent === x.value} onClick={() => { setA({ ...a, accent: x.value }); preview("--accent", x.value); }} className={cn("flex h-11 items-center gap-2 rounded-full border-2 pl-1.5 pr-3 text-sm", a.accent === x.value ? "border-ink" : "border-line")}><span className="h-7 w-7 rounded-full" style={{ backgroundColor: x.value }} />{x.name}</button>)}</div>
        </fieldset>
        <fieldset><legend className="mb-2 text-sm font-semibold">Background</legend>
          <div className="flex flex-wrap gap-2">{BACKGROUNDS.map((x) => <button key={x.value} type="button" aria-pressed={a.background === x.value} onClick={() => { setA({ ...a, background: x.value }); preview("--bg", x.value); }} className={cn("flex h-11 items-center gap-2 rounded-full border-2 pl-1.5 pr-3 text-sm", a.background === x.value ? "border-ink" : "border-line")}><span className="h-7 w-7 rounded-full border border-line" style={{ backgroundColor: x.value }} />{x.name}</button>)}</div>
        </fieldset>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field id="mode" label="Mode">{(p) => <Select {...p} value={a.mode} onChange={(e) => setA({ ...a, mode: e.target.value as typeof a.mode })}><option value="light">Light</option><option value="dark">Dark</option><option value="schedule">Dark at night</option><option value="auto">Follow device</option></Select>}</Field>
          {a.mode === "schedule" && <>
            <Field id="ns" label="Night starts">{(p) => <Input {...p} type="time" value={a.nightStart} onChange={(e) => setA({ ...a, nightStart: e.target.value })} />}</Field>
            <Field id="ne" label="Night ends">{(p) => <Input {...p} type="time" value={a.nightEnd} onChange={(e) => setA({ ...a, nightEnd: e.target.value })} />}</Field>
          </>}
          <Field id="season" label="Seasonal decorations" hint="Automatic follows the seasons where you live.">{(p) => <Select {...p} value={a.seasonal} onChange={(e) => setA({ ...a, seasonal: e.target.value as typeof a.seasonal })}><option value="off">Off</option><option value="auto">Automatic</option><option value="winter">Winter</option><option value="spring">Spring</option><option value="summer">Summer</option><option value="autumn">Autumn</option></Select>}</Field>
          <Field id="fs" label="Text size">{(p) => <Select {...p} value={a.fontScale} onChange={(e) => { setA({ ...a, fontScale: Number(e.target.value) }); preview("--font-scale", e.target.value); }}>{[0.9, 1, 1.1, 1.25, 1.4].map((v) => <option key={v} value={v}>{Math.round(v * 100)}%</option>)}</Select>}</Field>
          <Field id="ws" label="Week starts">{(p) => <Select {...p} value={a.weekStartsOn} onChange={(e) => setA({ ...a, weekStartsOn: Number(e.target.value) as 0 | 1 })}><option value={0}>Sunday</option><option value={1}>Monday</option></Select>}</Field>
          <Field id="qs" label="Quiet hours start">{(p) => <Input {...p} type="time" value={q.start} onChange={(e) => setQ({ ...q, start: e.target.value })} />}</Field>
          <Field id="qe" label="Quiet hours end">{(p) => <Input {...p} type="time" value={q.end} onChange={(e) => setQ({ ...q, end: e.target.value })} />}</Field>
          <Field id="dsh" label="Calendar day starts">{(p) => <Select {...p} value={c.dayStartHour} onChange={(e) => setC({ ...c, dayStartHour: Number(e.target.value) })}>{Array.from({ length: 13 }, (_, i) => <option key={i} value={i}>{i}:00</option>)}</Select>}</Field>
          <Field id="deh" label="Calendar day ends">{(p) => <Select {...p} value={c.dayEndHour} onChange={(e) => setC({ ...c, dayEndHour: Number(e.target.value) })}>{Array.from({ length: 13 }, (_, i) => <option key={i} value={i + 12}>{i + 12}:00</option>)}</Select>}</Field>
          <Field id="cur" label="Currency" hint="For house costs and allowance.">{(p) => <Select {...p} value={currency} onChange={(e) => setCurrency(e.target.value)}>{["USD", "CAD", "EUR", "GBP", "AUD", "NZD", "CHF", "SEK", "NOK", "DKK", "JPY", "INR", "MXN", "BRL", "ZAR"].map((x) => <option key={x} value={x}>{x}</option>)}</Select>}</Field>
          <Field id="dr" label="Default event reminder">{(p) => <Select {...p} value={c.defaultReminderMinutes ?? ""} onChange={(e) => setC({ ...c, defaultReminderMinutes: e.target.value === "" ? null : Number(e.target.value) })}><option value="">None</option>{[10, 15, 30, 60, 120, 1440].map((m) => <option key={m} value={m}>{m < 60 ? `${m} min` : m < 1440 ? `${m / 60} h` : "1 day"} before</option>)}</Select>}</Field>
        </div>
        <Checkbox label="24-hour clock" checked={a.clock24h} onChange={(e) => setA({ ...a, clock24h: e.target.checked })} />
        <div className="flex justify-end"><Button disabled={pending} onClick={() => start(async () => { const r = await saveSettings({ appearance: a, quietHours: q, calendar: c, currency }); setMsg(r.error ? { tone: "danger", text: r.error } : { tone: "ok", text: "Saved." }); })}>Save look</Button></div>
      </div>
    </Card>
  );
}
