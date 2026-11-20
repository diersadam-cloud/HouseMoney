import { requireStaffPage } from "@/modules/staff/session";
import { AdminTitle, Empty, Table, td, th } from "@/components/admin/shell";
import { isoDateFromNow } from "@/lib/utils";

export const metadata = { title: "Reports" };

const DEFINITIONS: [string, string][] = [
  ["content_view", "A guide or episode page loaded in a browser that runs JavaScript, once per page per browser tab."],
  ["calculator_started", "A visitor changed at least one calculator input (once per calculator per tab)."],
  ["calculator_completed", "A valid result was on screen 2 seconds after the visitor's latest edit (once per calculator per tab). No values are sent."],
  ["newsletter_requested", "Not counted separately in V1; see subscriber totals."],
  ["newsletter_confirmed", "A confirmation link was successfully used (server-side count)."],
  ["placement_rendered", "A page containing the sponsor unit loaded (once per placement per tab). NOT a viewable impression."],
  ["placement_clicked", "A sponsored-link redirect, at most 5 per network per placement per hour."],
  ["inquiry_submitted", "An advertiser inquiry was saved (server-side count)."],
  ["campaign_arrival", "A visit arrived with an allowlisted campaign id (?hm= or utm_campaign)."],
];

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ days?: string }> }) {
  const ctx = await requireStaffPage("reports.view");
  const days = Math.min(Math.max(Number((await searchParams).days) || 30, 1), 366);
  const since = isoDateFromNow(-days);
  const { data } = await ctx.supabase.from("aggregate_analytics").select("metric, dimension, count").gte("day", since).limit(10000);
  const totals = new Map<string, number>();
  const byDim = new Map<string, number>();
  for (const r of data ?? []) {
    totals.set(r.metric, (totals.get(r.metric) ?? 0) + Number(r.count));
    if (r.dimension) byDim.set(`${r.metric}|${r.dimension}`, (byDim.get(`${r.metric}|${r.dimension}`) ?? 0) + Number(r.count));
  }
  const top = [...byDim.entries()].sort((a, b) => b[1] - a[1]).slice(0, 40);
  return (
    <>
      <AdminTitle title="Reports" intro={`Aggregate daily counts for the last ${days} days. No visitor identifiers or calculator values are collected.`} actions={<nav className="flex gap-2 text-sm">{[7, 30, 90, 365].map((d) => <a key={d} href={`/admin/reports?days=${d}`} className="rounded-full border border-line bg-white px-3 py-1">{d} days</a>)}</nav>} />
      {!data?.length ? <Empty>No measurement data yet. Counts appear once real visitors use the site.</Empty> : (
        <>
          <ul className="mb-8 grid gap-4 sm:grid-cols-3 lg:grid-cols-4">{DEFINITIONS.filter(([m]) => totals.has(m)).map(([m]) => (
            <li key={m} className="rounded-xl border border-line bg-white p-4"><p className="num font-display text-3xl font-semibold">{totals.get(m)}</p><p className="text-sm text-muted">{m.replace(/_/g, " ")}</p></li>
          ))}</ul>
          <Table caption="Top items"><thead><tr><th className={th}>Metric</th><th className={th}>Item</th><th className={`${th} text-right`}>Count</th></tr></thead>
            <tbody>{top.map(([k, n]) => { const [m, d] = k.split("|"); return <tr key={k}><td className={td}>{m!.replace(/_/g, " ")}</td><td className={`${td} font-mono text-xs`}>{d}</td><td className={`${td} num text-right`}>{n}</td></tr>; })}</tbody>
          </Table>
        </>
      )}
      <section className="mt-10 rounded-xl border border-line bg-white p-5 text-sm">
        <h2 className="text-lg font-semibold">Definitions & limitations</h2>
        <dl className="mt-3 space-y-2">{DEFINITIONS.map(([m, d]) => <div key={m}><dt className="font-mono font-semibold">{m}</dt><dd className="text-muted">{d}</dd></div>)}</dl>
        <p className="mt-4 text-muted">All counts exclude browsers sending Global Privacy Control or Do Not Track, requests with automated-looking user agents, and visitors with JavaScript disabled. Per-tab deduplication means one person can be counted more than once across tabs or days. Counts are directional, not audited.</p>
      </section>
    </>
  );
}
