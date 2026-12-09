import { createHash } from "node:crypto";
import { Phone, Wifi, Moon, AlertTriangle, CalendarDays, UtensilsCrossed } from "lucide-react";
import { createAdminClient } from "@/lib/supabase/admin";
import { loadOccurrences } from "@/lib/calendar/queries";
import { fmtTime, localDateKey } from "@/lib/format";
import { Wordmark } from "@/components/brand/logo";
import { rateLimit } from "@/lib/security/rate-limit";
import { clientIp } from "@/lib/security/request";

export const metadata = { title: "House info", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

interface View {
  label: string; household: string; timezone: string; expiresAt: string; householdId: string; schedule: boolean; meals: boolean;
  contacts?: { name: string; relation?: string; phone: string }[]; wifi?: { name: string; password: string | null }; notes?: string | null;
  people?: { name: string; emoji: string | null; color: string; kind: string; age: number | null; allergies: string[]; diet: string[]; bedtime: string | null }[];
}

/**
 * Babysitter / guest view. No account: the link's token is hashed and looked up by a
 * database function that returns only what the household chose to share, until the pass
 * expires or is revoked. Events come from shared calendars only; private events never.
 */
export default async function GuestPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const bad = <main className="mx-auto max-w-lg p-8"><Wordmark /><h1 className="mt-8 text-3xl">This link isn&apos;t active</h1><p className="mt-2 text-muted">It may have expired or been turned off. Ask the family for a new one.</p></main>;
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token) || !rateLimit(`guest:${await clientIp()}`, 60, 60_000).ok) return bad;
  const admin = createAdminClient();
  const { data } = await admin.rpc("guest_pass_view", { p_token_hash: createHash("sha256").update(token).digest("hex") });
  const v = data as unknown as View | null;
  if (!v) return bad;
  const tz = v.timezone, now = new Date(), today = localDateKey(now, tz), tomorrow = localDateKey(new Date(now.getTime() + 86400_000), tz);
  let events: { title: string; day: string; time: string | null }[] = [];
  if (v.schedule) {
    const { occurrences, calendars } = await loadOccurrences(admin, v.householdId, new Date(now.getTime() - 12 * 3600_000), new Date(now.getTime() + 60 * 3600_000));
    const shared = new Set(calendars.filter((c) => c.visibility === "household").map((c) => c.id));
    events = occurrences.filter((o) => shared.has(o.calendarId) && o.visibility !== "private")
      .map((o) => ({ title: o.title, day: o.allDay ? o.startDate! : localDateKey(o.start, tz), time: o.allDay ? null : fmtTime(o.start, tz, false) }))
      .filter((e) => e.day === today || e.day === tomorrow);
  }
  const { data: meals } = v.meals ? await admin.from("meal_plan_entries").select("date,slot,title, recipes(title)").eq("household_id", v.householdId).in("date", [today, tomorrow]) : { data: [] };
  const until = new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "short", hour: "numeric", minute: "2-digit" }).format(new Date(v.expiresAt));
  const section = "rounded-3xl bg-card p-5 shadow-card";
  return (
    <main className="mx-auto max-w-3xl space-y-4 p-4 sm:p-8" data-testid="guest-view">
      <Wordmark />
      <header>
        <h1 className="text-3xl">{v.household}</h1>
        <p className="text-muted">For {v.label} · this page works until {until}</p>
      </header>
      {v.contacts && v.contacts.length > 0 && (
        <section aria-label="Emergency contacts" className={section}>
          <h2 className="mb-2 flex items-center gap-2 font-display text-xl"><Phone className="h-5 w-5 text-accent" />Who to call</h2>
          <p className="mb-2 text-sm font-semibold text-danger">In an emergency call 911 (or your local emergency number) first.</p>
          <ul className="divide-y divide-line">{v.contacts.map((c, i) => (
            <li key={i} className="flex items-center gap-3 py-2"><span className="flex-1"><strong>{c.name}</strong>{c.relation && <span className="text-muted"> · {c.relation}</span>}</span>
              <a className="inline-flex h-11 items-center rounded-full bg-accent px-4 font-semibold text-accent-ink" href={`tel:${c.phone.replace(/[^+\d]/g, "")}`}>{c.phone}</a></li>
          ))}</ul>
        </section>
      )}
      {v.people && v.people.length > 0 && (
        <section aria-label="The kids" className={section}>
          <h2 className="mb-2 font-display text-xl">The kids{v.people.some((p) => p.kind === "pet") ? " and pets" : ""}</h2>
          <ul className="grid gap-3 sm:grid-cols-2">{v.people.map((p) => (
            <li key={p.name} className="rounded-2xl bg-elevated p-3">
              <p className="text-lg font-semibold"><span aria-hidden>{p.emoji ?? ""} </span>{p.name}{p.age != null && p.kind !== "pet" && <span className="font-normal text-muted"> · {p.age}</span>}</p>
              {p.allergies.length > 0 && <p className="mt-1 flex items-start gap-1 font-semibold text-danger"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />Allergic to {p.allergies.join(", ")}</p>}
              {p.diet.length > 0 && <p className="text-sm text-muted">Diet: {p.diet.join(", ")}</p>}
              {p.bedtime && <p className="mt-1 flex items-center gap-1 text-sm"><Moon className="h-4 w-4" />Bedtime {p.bedtime}</p>}
            </li>
          ))}</ul>
        </section>
      )}
      {v.wifi && (
        <section aria-label="Wi-Fi" className={section}>
          <h2 className="mb-2 flex items-center gap-2 font-display text-xl"><Wifi className="h-5 w-5 text-accent" />Wi-Fi</h2>
          <p>Network <strong className="select-all">{v.wifi.name}</strong>{v.wifi.password && <> · Password <strong className="select-all font-mono">{v.wifi.password}</strong></>}</p>
        </section>
      )}
      {v.schedule && (
        <section aria-label="Schedule" className={section}>
          <h2 className="mb-2 flex items-center gap-2 font-display text-xl"><CalendarDays className="h-5 w-5 text-accent" />Today and tomorrow</h2>
          {events.length === 0 ? <p className="text-muted">Nothing on the family calendar.</p> : (
            <ul className="space-y-1">{events.map((e, i) => <li key={i}><span className="font-semibold">{e.day === today ? "Today" : "Tomorrow"} · {e.time ?? "All day"}</span> — {e.title}</li>)}</ul>
          )}
        </section>
      )}
      {v.meals && (meals ?? []).length > 0 && (
        <section aria-label="Meals" className={section}>
          <h2 className="mb-2 flex items-center gap-2 font-display text-xl"><UtensilsCrossed className="h-5 w-5 text-accent" />Meals</h2>
          <ul className="space-y-1">{(meals ?? []).map((m, i) => <li key={i}>{m.date === today ? "Today" : "Tomorrow"} · <span className="capitalize">{m.slot}</span>: {m.recipes?.title ?? m.title}</li>)}</ul>
        </section>
      )}
      {v.notes && <section aria-label="Notes" className={section}><h2 className="mb-2 font-display text-xl">Good to know</h2><p className="whitespace-pre-line">{v.notes}</p></section>}
    </main>
  );
}
