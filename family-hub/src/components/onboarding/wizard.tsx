"use client";
import { useActionState, useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, ChevronLeft, PawPrint, Plus, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input, Select, Checkbox } from "@/components/ui/field";
import { Alert } from "@/components/ui/badge";
import { MemberAvatar } from "@/components/ui/avatar";
import { MemberForm } from "@/components/members/member-form";
import { saveBasics, saveLocation, saveSettings, finishOnboarding } from "@/modules/household/actions";
import { ACCENTS } from "@/lib/settings";
import { cn } from "@/lib/utils";
import type { Household, Member } from "@/lib/session";
import type { HouseholdSettings } from "@/lib/settings";

const STEPS = ["Household", "Location", "Family", "Preferences", "Finish"] as const;

export function OnboardingWizard({ household, me, members, settings, timezones, step: initial }: { household: Household | null; me: Member | null; members: Member[]; settings: HouseholdSettings; timezones: string[]; step: number }) {
  const [step, setStep] = useState(household ? initial : 0);
  const router = useRouter();
  const go = (n: number) => {
    setStep(n);
    router.replace(`/onboarding?step=${n}`, { scroll: true });
  };
  return (
    <div className="mx-auto max-w-2xl px-5 py-10 sm:py-14">
      <ol className="mb-10 flex items-center gap-2" aria-label="Setup progress">
        {STEPS.map((s, i) => (
          <li key={s} className="flex flex-1 flex-col gap-2">
            <span className={cn("h-1.5 rounded-full", i <= step ? "bg-accent" : "bg-line")} />
            <span className={cn("hidden text-xs font-semibold sm:block", i === step ? "text-ink" : "text-muted")} aria-current={i === step ? "step" : undefined}>{s}</span>
          </li>
        ))}
      </ol>
      {step === 0 && <BasicsStep household={household} me={me} timezones={timezones} onNext={() => go(1)} />}
      {step === 1 && <LocationStep household={household!} onBack={() => go(0)} onNext={() => go(2)} />}
      {step === 2 && <FamilyStep members={members} onBack={() => go(1)} onNext={() => go(3)} />}
      {step === 3 && <PreferencesStep settings={settings} onBack={() => go(2)} onNext={() => go(4)} />}
      {step === 4 && <FinishStep members={members} household={household!} onBack={() => go(3)} />}
    </div>
  );
}

function StepHeader({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <header className="mb-8">
      <h1 className="text-4xl sm:text-5xl">{title}</h1>
      {children && <p className="mt-3 text-lg text-muted">{children}</p>}
    </header>
  );
}

function Nav({ onBack, next, pending, skip }: { onBack?: () => void; next?: React.ReactNode; pending?: boolean; skip?: () => void }) {
  return (
    <div className="mt-8 flex items-center justify-between gap-3">
      {onBack ? <Button variant="ghost" onClick={onBack}><ChevronLeft className="h-5 w-5" />Back</Button> : <span />}
      <div className="flex gap-3">
        {skip && <Button variant="secondary" onClick={skip}>Skip for now</Button>}
        {next ?? null}
        {pending !== undefined && <Button type="submit" size="lg" disabled={pending}>{pending ? "Saving…" : "Continue"}</Button>}
      </div>
    </div>
  );
}

function BasicsStep({ household, me, timezones, onNext }: { household: Household | null; me: Member | null; timezones: string[]; onNext: () => void }) {
  const [state, action, pending] = useActionState(saveBasics, null);
  const browserTz = useMemo(() => (typeof Intl !== "undefined" ? Intl.DateTimeFormat().resolvedOptions().timeZone : "UTC"), []);
  useEffect(() => {
    if (state?.ok) onNext();
  }, [state, onNext]);
  return (
    <form action={action}>
      <StepHeader title={household ? "Your household" : "Let's set up your home"}>Just the essentials. Everything can be changed later.</StepHeader>
      {state?.error && <Alert tone="danger" className="mb-5">{state.error}</Alert>}
      <div className="space-y-5">
        <Field id="name" label="Household name" error={state?.fieldErrors?.name} hint='For example, "The Rivera Family"'>
          {(a) => <Input {...a} name="name" defaultValue={household?.name ?? ""} required maxLength={80} autoFocus />}
        </Field>
        <Field id="ownerName" label="Your name" error={state?.fieldErrors?.ownerName}>
          {(a) => <Input {...a} name="ownerName" defaultValue={me?.display_name ?? ""} required maxLength={60} />}
        </Field>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field id="timezone" label="Time zone" error={state?.fieldErrors?.timezone}>
            {(a) => (
              <Select {...a} name="timezone" defaultValue={household?.timezone ?? browserTz}>
                {timezones.map((tz) => <option key={tz} value={tz}>{tz.replaceAll("_", " ")}</option>)}
              </Select>
            )}
          </Field>
          <Field id="units" label="Units">
            {(a) => (
              <Select {...a} name="units" defaultValue={household?.units ?? "imperial"}>
                <option value="imperial">Imperial (°F, miles)</option>
                <option value="metric">Metric (°C, km)</option>
              </Select>
            )}
          </Field>
        </div>
      </div>
      <Nav pending={pending} />
    </form>
  );
}

function LocationStep({ household, onBack, onNext }: { household: Household; onBack: () => void; onNext: () => void }) {
  const [state, action, pending] = useActionState(saveLocation, null);
  return (
    <form action={action}>
      <StepHeader title="Where is home?">Used only for local weather and weather-related reminders. A city is enough.</StepHeader>
      {state?.error && <Alert tone="danger" className="mb-5">{state.error}</Alert>}
      {state?.ok && state.message && <Alert tone={household.latitude ? "ok" : "warning"} className="mb-5">{state.message}</Alert>}
      <div className="grid gap-5 sm:grid-cols-2">
        <Field id="city" label="City" optional>{(a) => <Input {...a} name="city" defaultValue={household.city ?? ""} />}</Field>
        <Field id="region" label="State / region" optional>{(a) => <Input {...a} name="region" defaultValue={household.region ?? ""} />}</Field>
        <Field id="postalCode" label="Postal code" optional>{(a) => <Input {...a} name="postalCode" defaultValue={household.postal_code ?? ""} />}</Field>
        <Field id="country" label="Country code" optional hint="Two letters, e.g. US" error={state?.fieldErrors?.country}>{(a) => <Input {...a} name="country" defaultValue={household.country ?? "US"} maxLength={2} />}</Field>
        <Field id="addressLine" label="Street address" optional hint="Not required. Kept private to administrators." className="sm:col-span-2">{(a) => <Input {...a} name="addressLine" defaultValue={household.address_line ?? ""} autoComplete="street-address" />}</Field>
      </div>
      <Nav onBack={onBack} skip={onNext} pending={pending} next={state?.ok ? <Button size="lg" onClick={onNext}>Continue</Button> : undefined} />
    </form>
  );
}

function FamilyStep({ members, onBack, onNext }: { members: Member[]; onBack: () => void; onNext: () => void }) {
  const [adding, setAdding] = useState<"person" | "pet" | null>(members.length <= 1 ? "person" : null);
  const router = useRouter();
  return (
    <div>
      <StepHeader title="Who lives here?">Add everyone who should appear on the calendar and dashboard. Children don&apos;t need email addresses.</StepHeader>
      <ul className="mb-6 grid gap-3 sm:grid-cols-2">
        {members.map((m) => (
          <li key={m.id} className="flex items-center gap-3 rounded-2xl border border-line bg-card p-3">
            <MemberAvatar name={m.display_name} color={m.color} emoji={m.avatar_emoji} />
            <div>
              <p className="font-semibold">{m.display_name}</p>
              <p className="text-sm capitalize text-muted">{m.kind === "pet" ? m.species || "Pet" : m.role}</p>
            </div>
          </li>
        ))}
      </ul>
      {adding ? (
        <Card className="p-5">
          <MemberForm kind={adding} compact onDone={() => { setAdding(null); router.refresh(); }} />
        </Card>
      ) : (
        <div className="flex flex-wrap gap-3">
          <Button variant="secondary" onClick={() => setAdding("person")}><UserRound className="h-5 w-5" />Add a person</Button>
          <Button variant="secondary" onClick={() => setAdding("pet")}><PawPrint className="h-5 w-5" />Add a pet</Button>
        </div>
      )}
      <Nav onBack={onBack} next={<Button size="lg" onClick={onNext}>{members.length > 1 ? "Continue" : "Continue without others"}</Button>} />
    </div>
  );
}

function PreferencesStep({ settings, onBack, onNext }: { settings: HouseholdSettings; onBack: () => void; onNext: () => void }) {
  const [accent, setAccent] = useState(settings.appearance.accent);
  const [mode, setMode] = useState(settings.appearance.mode);
  const [weekStart, setWeekStart] = useState<0 | 1>(settings.appearance.weekStartsOn);
  const [clock24h, setClock24h] = useState(settings.appearance.clock24h);
  const [quietStart, setQuietStart] = useState(settings.quietHours.start);
  const [quietEnd, setQuietEnd] = useState(settings.quietHours.end);
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();
  const save = () =>
    start(async () => {
      const r = await saveSettings({ appearance: { accent, mode, weekStartsOn: weekStart, clock24h }, quietHours: { start: quietStart, end: quietEnd } });
      if (r.error) setError(r.error);
      else onNext();
    });
  return (
    <div>
      <StepHeader title="Make it yours">Pick a look and a few household rhythms.</StepHeader>
      {error && <Alert tone="danger" className="mb-5">{error}</Alert>}
      <div className="space-y-7">
        <fieldset>
          <legend className="mb-3 text-sm font-semibold">Accent color</legend>
          <div className="flex flex-wrap gap-3">
            {ACCENTS.map((a) => (
              <button key={a.value} type="button" onClick={() => { setAccent(a.value); document.documentElement.style.setProperty("--accent", a.value); }}
                className={cn("flex items-center gap-2 rounded-full border-2 py-1.5 pl-1.5 pr-4 text-sm font-medium", accent === a.value ? "border-ink" : "border-line")} aria-pressed={accent === a.value}>
                <span className="h-8 w-8 rounded-full" style={{ backgroundColor: a.value }} />{a.name}
              </button>
            ))}
          </div>
        </fieldset>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field id="mode" label="Light or dark">
            {(a) => (
              <Select {...a} value={mode} onChange={(e) => setMode(e.target.value as typeof mode)}>
                <option value="light">Always light</option>
                <option value="dark">Always dark</option>
                <option value="schedule">Dark at night</option>
                <option value="auto">Follow the device</option>
              </Select>
            )}
          </Field>
          <Field id="weekStart" label="Weeks start on">
            {(a) => (
              <Select {...a} value={weekStart} onChange={(e) => setWeekStart(Number(e.target.value) as 0 | 1)}>
                <option value={0}>Sunday</option>
                <option value={1}>Monday</option>
              </Select>
            )}
          </Field>
          <Field id="quietStart" label="Quiet hours start" hint="No spoken or push reminders">{(a) => <Input {...a} type="time" value={quietStart} onChange={(e) => setQuietStart(e.target.value)} />}</Field>
          <Field id="quietEnd" label="Quiet hours end">{(a) => <Input {...a} type="time" value={quietEnd} onChange={(e) => setQuietEnd(e.target.value)} />}</Field>
        </div>
        <Checkbox label="Use a 24-hour clock" checked={clock24h} onChange={(e) => setClock24h(e.target.checked)} />
      </div>
      <Nav onBack={onBack} next={<Button size="lg" onClick={save} disabled={pending}>{pending ? "Saving…" : "Continue"}</Button>} />
    </div>
  );
}

function FinishStep({ members, household, onBack }: { members: Member[]; household: Household; onBack: () => void }) {
  const [pending, start] = useTransition();
  const items = [
    { done: true, label: `${household.name} created` },
    { done: members.length > 1, label: `${members.length} ${members.length === 1 ? "profile" : "profiles"} added` },
    { done: household.latitude !== null, label: household.latitude !== null ? "Weather location set" : "Weather location not set (add it in Settings)" },
  ];
  return (
    <div>
      <StepHeader title="You're all set">Next, you can connect Google Calendar, pair a wall display, and invite other adults — all from Settings.</StepHeader>
      <ul className="space-y-3">
        {items.map((i) => (
          <li key={i.label} className="flex items-center gap-3 text-lg">
            <span className={cn("flex h-8 w-8 items-center justify-center rounded-full", i.done ? "bg-ok-soft text-ok" : "bg-warning-soft text-warning")}>{i.done ? <Check className="h-5 w-5" /> : <Plus className="h-5 w-5 rotate-45" />}</span>
            {i.label}
          </li>
        ))}
      </ul>
      <Nav onBack={onBack} next={<Button size="lg" disabled={pending} onClick={() => start(() => finishOnboarding())}>{pending ? "Opening…" : "Go to my dashboard"}</Button>} />
    </div>
  );
}
