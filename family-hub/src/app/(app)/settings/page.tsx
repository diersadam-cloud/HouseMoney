import Link from "next/link";
import { CalendarDays, Check, Circle, LayoutDashboard, Monitor, ShieldCheck, Users } from "lucide-react";
import { requireContext } from "@/lib/session";
import { createUserClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/shell/page-header";
import { Card } from "@/components/ui/card";
import { googleConfigured } from "@/lib/env";
import { cn } from "@/lib/utils";

export const metadata = { title: "Settings" };

export default async function SettingsOverview() {
  const ctx = await requireContext();
  const supabase = await createUserClient();
  const admin = ctx.can("settings", "manage");
  const [{ count: devices }, { count: integrations }, { data: pins }] = await Promise.all([
    supabase.from("devices").select("id", { count: "exact", head: true }).eq("household_id", ctx.household.id).is("revoked_at", null),
    supabase.from("integrations").select("id", { count: "exact", head: true }).eq("household_id", ctx.household.id).eq("status", "connected"),
    supabase.rpc("members_with_pin", { p_household_id: ctx.household.id }),
  ]);
  const adults = ctx.members.filter((m) => ["owner", "admin", "adult"].includes(m.role));
  const checklist = [
    { done: Boolean(ctx.household.latitude), label: "Set your location for weather", href: "/settings/household" },
    { done: ctx.members.length > 1, label: "Add family members", href: "/family" },
    { done: (integrations ?? 0) > 0, label: googleConfigured() ? "Connect Google Calendar or a calendar feed" : "Add a calendar feed (Google needs server credentials — see INTEGRATIONS.md)", href: "/settings/calendars" },
    { done: adults.every((m) => (pins ?? []).includes(m.id)), label: "Give every adult a PIN for shared displays", href: "/family" },
    { done: (devices ?? 0) > 0, label: "Pair a wall display", href: "/settings/devices" },
  ];
  const tiles = [
    { href: "/settings/calendars", icon: CalendarDays, title: "Calendars", body: "Shared, personal and synced calendars" },
    { href: "/settings/dashboards", icon: LayoutDashboard, title: "Dashboards", body: "Layouts for each screen", show: ctx.can("dashboard", "manage") },
    { href: "/settings/devices", icon: Monitor, title: "Displays", body: `${devices ?? 0} paired`, show: ctx.can("devices", "view") },
    { href: "/settings/permissions", icon: ShieldCheck, title: "Permissions", body: "What each role can do", show: admin },
    { href: "/family", icon: Users, title: "Family", body: "Profiles, PINs and logins" },
  ].filter((t) => t.show !== false);
  return (
    <>
      <PageHeader title="Settings" subtitle={ctx.household.name} />
      {admin && (
        <Card className="mb-6 p-6">
          <h2 className="mb-4 text-xl">Setup checklist</h2>
          <ul className="space-y-2">
            {checklist.map((c) => (
              <li key={c.label}>
                <Link href={c.href} className="flex min-h-11 items-center gap-3 rounded-xl px-2 hover:bg-ink/5">
                  <span className={cn("flex h-7 w-7 items-center justify-center rounded-full", c.done ? "bg-ok-soft text-ok" : "bg-ink/5 text-muted")}>{c.done ? <Check className="h-4 w-4" /> : <Circle className="h-3 w-3" />}</span>
                  <span className={cn(c.done && "text-muted line-through")}>{c.label}</span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}
      {admin && !ctx.isDevice && (
        <Card className="mb-6 flex flex-wrap items-center gap-4 p-6">
          <div className="min-w-0 flex-1"><h2 className="text-xl">Your data</h2><p className="text-sm text-muted">Download everything this household has stored (JSON) — for backups or moving to another server. Connection secrets are never included.</p></div>
          <div className="flex flex-wrap gap-2">
            <a href="/api/export" download className="inline-flex h-12 items-center rounded-full border border-line bg-card px-6 font-semibold hover:bg-ink/5">Export household data</a>
            <a href="/api/export/files" download className="inline-flex h-12 items-center rounded-full border border-line bg-card px-6 font-semibold hover:bg-ink/5">Export files and photos (ZIP)</a>
          </div>
        </Card>
      )}
      <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {tiles.map((t) => (
          <li key={t.href}><Link href={t.href}><Card className="flex h-full items-start gap-4 p-5 transition hover:shadow-lg"><t.icon className="h-7 w-7 text-accent" /><div><p className="text-lg font-semibold">{t.title}</p><p className="text-sm text-muted">{t.body}</p></div></Card></Link></li>
        ))}
      </ul>
    </>
  );
}
