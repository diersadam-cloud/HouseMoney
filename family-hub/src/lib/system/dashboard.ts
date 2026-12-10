import "server-only";
import type { AppContext } from "@/lib/session";
import { createUserClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { disks, dnsCheck, hostInfo, ntpCheck, serviceChecks, type Check } from "./health";

const ago = (iso: string, now: number) => { const s = Math.round((now - new Date(iso).getTime()) / 1000); return s < 90 ? "just now" : s < 3600 ? `${Math.round(s / 60)} min ago` : s < 172800 ? `${Math.round(s / 3600)} h ago` : new Date(iso).toLocaleString(); };

/** Everything the System page shows, measured now. The caller must be a household admin (the page checks). */
export async function loadSystemDashboard(ctx: AppContext) {
  const supabase = await createUserClient();
  const admin = createAdminClient(); // operational data only (jobs without a household)
  const dbStart = Date.now();
  const [host, disk, services, dns, ntp, stats, beats, backups, devices, remotes, errors, jobs] = await Promise.all([
    hostInfo(), disks(), serviceChecks(), dnsCheck(), ntpCheck(),
    supabase.rpc("system_storage_stats"),
    supabase.from("system_heartbeats").select("component,last_seen,info"),
    supabase.from("system_backups").select("id,started_at,finished_at,status,kind,file_name,size_bytes,target,verified,error").order("started_at", { ascending: false }).limit(10),
    supabase.from("devices").select("id,name,room,last_seen_at,battery_level,charging,browser,ip_address,clock_skew_ms,screen_on,app_version").eq("household_id", ctx.household.id).is("revoked_at", null).order("name"),
    supabase.from("device_remote_admin").select("device_id,last_status,last_checked_at").eq("household_id", ctx.household.id),
    supabase.from("app_errors").select("id,source,message,path,occurrences,last_seen").order("last_seen", { ascending: false }).limit(30),
    admin.from("jobs").select("id,kind,status,attempts,last_error,finished_at,created_at").in("status", ["failed", "dead"]).order("created_at", { ascending: false }).limit(15),
  ]);
  const now = Date.now();
  const db: Check = stats.error ? { name: "Database", status: "failed", detail: stats.error.message } : { name: "Database", status: "ok", detail: "Answering queries", ms: now - dbStart };
  const worker = beats.data?.find((b) => b.component === "worker");
  const workerAge = worker ? (now - new Date(worker.last_seen).getTime()) / 1000 : Infinity;
  const workerCheck: Check = { name: "Background worker (reminders, schedules)", status: workerAge < 120 ? "ok" : workerAge < 900 ? "warning" : "failed", detail: worker ? `last ran ${ago(worker.last_seen, now)}` : "has never reported" };
  const lastOk = backups.data?.find((b) => b.status === "succeeded");
  const backupAge = lastOk?.finished_at ? (now - new Date(lastOk.finished_at).getTime()) / 3600_000 : Infinity;
  const backupCheck: Check = { name: "Backups", status: backupAge < 26 ? "ok" : backupAge < 72 ? "warning" : "failed", detail: lastOk?.finished_at ? `last good backup ${ago(lastOk.finished_at, now)}${lastOk.verified ? " (verified)" : ""}` : "no successful backup yet" };
  const list = devices.data ?? [];
  const offline = list.filter((d) => !d.last_seen_at || now - new Date(d.last_seen_at).getTime() >= 150_000);
  const checks = [db, ...services, workerCheck, backupCheck, dns, ntp];
  const worst: "ok" | "warning" | "failed" = checks.some((c) => c.status === "failed") || disk.some((d) => d.status === "failed") ? "failed"
    : checks.some((c) => c.status === "warning") || disk.some((d) => d.status === "warning") || offline.length ? "warning" : "ok";
  return { host, disk, checks, s: stats.data?.[0], devices: list, remotes: remotes.data ?? [], backups: backups.data ?? [], errors: errors.data ?? [], jobs: jobs.data ?? [], offline, worst, now };
}
