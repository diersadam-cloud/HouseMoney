import { redirect } from "next/navigation";
import { requirePermission } from "@/lib/session";
import { type Check, type CheckStatus } from "@/lib/system/health";
import { loadSystemDashboard } from "@/lib/system/dashboard";
import { PageHeader } from "@/components/shell/page-header";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { AutoRefresh } from "@/components/system/auto-refresh";

export const metadata = { title: "System & server" };
export const dynamic = "force-dynamic";

const TONE: Record<CheckStatus, "ok" | "warning" | "danger" | "neutral"> = { ok: "ok", warning: "warning", failed: "danger", not_configured: "neutral" };
const LABEL: Record<CheckStatus, string> = { ok: "OK", warning: "Check", failed: "Problem", not_configured: "Not set up" };
const gb = (b: number) => `${(b / 1024 ** 3).toFixed(b >= 100 * 1024 ** 3 ? 0 : 1)} GB`;
const mb = (b: number) => (b >= 1024 ** 3 ? gb(b) : `${Math.max(0, Math.round(b / 1024 ** 2))} MB`);
const dur = (s: number) => (s >= 86400 ? `${Math.floor(s / 86400)} d ${Math.floor((s % 86400) / 3600)} h` : s >= 3600 ? `${Math.floor(s / 3600)} h ${Math.floor((s % 3600) / 60)} min` : `${Math.floor(s / 60)} min`);
const ago = (iso: string | null | undefined, now: number) => { if (!iso) return "never"; const s = Math.round((now - new Date(iso).getTime()) / 1000); return s < 90 ? "just now" : s < 3600 ? `${Math.round(s / 60)} min ago` : s < 172800 ? `${Math.round(s / 3600)} h ago` : new Date(iso).toLocaleString(); };

function Row({ c }: { c: Check }) {
  return (
    <li className="flex flex-wrap items-center gap-2 py-2">
      <Badge tone={TONE[c.status]}>{LABEL[c.status]}</Badge>
      <span className="font-semibold">{c.name}</span>
      <span className="text-sm text-muted">{c.detail}{c.ms != null ? ` · ${c.ms} ms` : ""}</span>
    </li>
  );
}

/** One place for the administrator: is the server healthy, are the tablets online, is there space, did backups run, what went wrong. */
export default async function SystemPage() {
  const ctx = await requirePermission("settings", "manage");
  if (ctx.isDevice) redirect("/settings");
  const { host, disk, checks, s: st, devices, remotes, backups, errors, jobs, offline, worst, now } = await loadSystemDashboard(ctx);
  const s = st;
  const online = (d: { id: string }) => !offline.some((o) => o.id === d.id);
  return (
    <>
      <AutoRefresh seconds={30} />
      <PageHeader title="System & server" subtitle={`${host.hostname} · up ${dur(host.uptimeSeconds)} · server time ${new Date(host.serverTime).toLocaleString(undefined, { timeZone: ctx.household.timezone })}`}
        actions={<Badge tone={TONE[worst]} data-testid="overall-status">{worst === "ok" ? "Everything looks good" : worst === "warning" ? "Needs a look" : "Something is wrong"}</Badge>} />
      <div className="grid gap-6 xl:grid-cols-2">
        <Card className="p-5"><h2 className="mb-2 text-xl">Services</h2><ul className="divide-y divide-line" data-testid="checks">{checks.map((c) => <Row key={c.name} c={c} />)}</ul></Card>
        <Card className="p-5" data-testid="resources">
          <h2 className="mb-2 text-xl">Server</h2>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
            <dt className="text-muted">Processor load (1/5/15 min)</dt><dd>{host.load.map((l) => l.toFixed(2)).join(" / ")} on {host.cpus} cores</dd>
            <dt className="text-muted">Memory</dt><dd>{gb(host.memoryUsed)} of {gb(host.memoryTotal)} used</dd>
            <dt className="text-muted">App running for</dt><dd>{dur(host.processUptimeSeconds)}</dd>
            <dt className="text-muted">Database size</dt><dd>{s ? mb(s.database_bytes) : "unknown"}</dd>
            <dt className="text-muted">Stored files</dt><dd>{s ? `${mb(s.files_bytes)} in ${s.files_count} files (${s.photos_count} photos, ${s.documents_count} documents)` : "unknown"}</dd>
          </dl>
          <h3 className="mb-1 mt-4 font-semibold">Disks</h3>
          {disk.length === 0 ? <p className="text-sm text-muted">No disks configured (SYSTEM_DISKS).</p> : (
            <ul className="space-y-2">{disk.map((d) => {
              const used = d.totalBytes ? 1 - d.freeBytes / d.totalBytes : 0;
              return (
                <li key={d.path} className="text-sm" data-testid={`disk-${d.name}`}>
                  <div className="flex justify-between"><span className="font-semibold">{d.name}</span><span>{d.totalBytes ? `${gb(d.freeBytes)} free of ${gb(d.totalBytes)}` : "not mounted"}</span></div>
                  <div className="mt-1 h-2 rounded-full bg-ink/10"><div className={d.status === "ok" ? "h-2 rounded-full bg-ok" : d.status === "warning" ? "h-2 rounded-full bg-warning" : "h-2 rounded-full bg-danger"} style={{ width: `${Math.round(used * 100)}%` }} /></div>
                </li>
              );
            })}</ul>
          )}
        </Card>
        <Card className="p-5 xl:col-span-2">
          <h2 className="mb-2 text-xl">Tablets and displays <span className="text-base font-normal text-muted">{devices.length - offline.length} of {devices.length} online</span></h2>
          {devices.length === 0 ? <p className="text-muted">No displays paired yet.</p> : (
            <div className="overflow-x-auto"><table className="w-full text-sm" data-testid="tablets">
              <thead><tr className="text-left text-muted"><th className="p-2">Display</th><th className="p-2">Status</th><th className="p-2">Battery</th><th className="p-2">Runs in</th><th className="p-2">Address</th><th className="p-2">Clock</th><th className="p-2">Fully Remote Admin</th></tr></thead>
              <tbody>{devices.map((d) => {
                const r = remotes.find((x) => x.device_id === d.id);
                return (
                  <tr key={d.id} className="border-t border-line">
                    <td className="p-2 font-semibold">{d.name}{d.room ? <span className="font-normal text-muted"> · {d.room}</span> : null}</td>
                    <td className="p-2"><Badge tone={online(d) ? "ok" : "danger"}>{online(d) ? (d.screen_on === false ? "Online, screen off" : "Online") : `Offline · ${ago(d.last_seen_at, now)}`}</Badge></td>
                    <td className="p-2">{d.battery_level != null ? `${d.battery_level}%${d.charging ? " ⚡" : ""}` : "—"}</td>
                    <td className="p-2">{d.browser === "fully" ? "Fully Kiosk" : d.browser === "android-app" ? "Android app" : d.browser ? "Browser" : "—"}</td>
                    <td className="p-2">{d.ip_address ?? "—"}</td>
                    <td className="p-2">{d.clock_skew_ms == null ? "—" : Math.abs(d.clock_skew_ms) < 2000 ? "in sync" : `${Math.round(d.clock_skew_ms / 1000)} s off`}</td>
                    <td className="p-2">{r ? <Badge tone={r.last_status === "ok" ? "ok" : r.last_status ? "danger" : "neutral"}>{r.last_status ?? "not checked"} · {ago(r.last_checked_at, now)}</Badge> : <span className="text-muted">not set up</span>}</td>
                  </tr>
                );
              })}</tbody>
            </table></div>
          )}
          <p className="mt-2 text-xs text-muted">Controls for each display are in Device management.</p>
        </Card>
        <Card className="p-5">
          <h2 className="mb-2 text-xl">Backups</h2>
          {backups.length === 0 ? <p className="text-muted">No backups have run yet. See OFFLINE_INSTALL.md → Backups.</p> : (
            <ul className="divide-y divide-line text-sm" data-testid="backups">{backups.map((b) => (
              <li key={b.id} className="flex flex-wrap items-center gap-2 py-2">
                <Badge tone={b.status === "succeeded" ? "ok" : b.status === "running" ? "info" : "danger"}>{b.status}</Badge>
                <span>{new Date(b.started_at).toLocaleString()}</span>
                <span className="text-muted">{b.kind}{b.size_bytes ? ` · ${mb(b.size_bytes)}` : ""}{b.verified ? " · verified" : ""}{b.target ? ` · ${b.target}` : ""}</span>
                {b.error && <span className="w-full text-danger">{b.error}</span>}
              </li>
            ))}</ul>
          )}
        </Card>
        <Card className="p-5">
          <h2 className="mb-2 text-xl">Application errors</h2>
          {errors.length === 0 && jobs.length === 0 ? <p className="text-muted" data-testid="no-errors">No errors recorded.</p> : (
            <ul className="divide-y divide-line text-sm" data-testid="errors">
              {errors.map((e) => (
                <li key={`e${e.id}`} className="py-2"><Badge tone="danger">{e.source}</Badge> <span className="font-semibold">{e.message}</span>
                  <span className="block text-xs text-muted">{e.path ?? ""} · {e.occurrences}× · last {ago(e.last_seen, now)}</span></li>
              ))}
              {jobs.map((j) => (
                <li key={`j${j.id}`} className="py-2"><Badge tone={j.status === "dead" ? "danger" : "warning"}>job {j.status}</Badge> <span className="font-semibold">{j.kind}</span>
                  <span className="block text-xs text-muted">{j.last_error ?? ""} · {j.attempts} attempts · {ago(j.finished_at ?? j.created_at, now)}</span></li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
