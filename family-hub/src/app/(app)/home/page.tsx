import Link from "next/link";
import { Newspaper } from "lucide-react";
import { requireContext } from "@/lib/session";
import { loadDashboard } from "@/lib/dashboard/data";
import { DashboardGrid } from "@/components/dashboard/grid";
import { Widget } from "@/components/dashboard/widgets";
import { Alert } from "@/components/ui/badge";
import { fmtDay } from "@/lib/format";
import { SeasonalDecor } from "@/components/brand/seasonal";
import { KidHome } from "@/components/kids/kid-home";
import { usesSimpleView } from "@/lib/kids";
import { activeSeason } from "@/lib/theme/seasons";
import { parseHouseholdSettings } from "@/lib/settings";

export const metadata = { title: "Home" };

function greeting(hour: number) {
  return hour < 5 ? "Good night" : hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
}

export default async function HomePage({ searchParams }: { searchParams: Promise<{ welcome?: string; denied?: string }> }) {
  const ctx = await requireContext();
  const { welcome, denied } = await searchParams;
  const d = await loadDashboard(ctx);
  const hour = Number(new Date().toLocaleString("en-US", { hour: "numeric", hour12: false, timeZone: d.tz }));
  if (usesSimpleView(ctx.member)) return <KidHome ctx={ctx} d={d} />;
  const rendered = Object.fromEntries(d.widgets.map((w) => [w.id, <Widget key={w.id} w={w} d={d} />]));
  return (
    <>
      <header className="mb-6">
        <p className="flex items-center gap-3 text-muted">{fmtDay(d.now, d.tz)}<SeasonalDecor season={activeSeason(parseHouseholdSettings(ctx.household.settings).appearance.seasonal, d.today, ctx.household.latitude)} /></p>
        <h1 className="text-4xl sm:text-5xl">{greeting(hour)}{ctx.member ? `, ${ctx.member.display_name}` : ""}</h1>
        <Link href="/briefing" className="mt-2 inline-flex items-center gap-1.5 text-sm font-semibold text-accent underline-offset-4 hover:underline"><Newspaper className="h-4 w-4" />Today&apos;s briefing</Link>
      </header>
      {welcome && <Alert tone="ok" title="Welcome to Family Hub" className="mb-5">Add events from the Calendar, connect Google Calendar and pair a wall display from Settings.</Alert>}
      {denied && <Alert tone="warning" className="mb-5">You don&apos;t have access to that page.</Alert>}
      <DashboardGrid layoutId={d.layout?.id ?? null} widgets={d.widgets} rendered={rendered} canEdit={d.canEditLayout} />
    </>
  );
}
