"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Card } from "@/components/ui/card";
import { Alert } from "@/components/ui/badge";
import { ACTIONS, MODULES, ROLE_LABELS, defaultPermission, type Role } from "@/lib/permissions/defaults";
import { setRolePermission } from "@/modules/admin/actions";
import { cn } from "@/lib/utils";

const ROLES = ["adult", "teen", "child", "guest", "display"] as const;
const MODULE_LABELS: Record<string, string> = { dashboard: "Dashboard", calendar: "Calendar", members: "Family members", devices: "Displays", settings: "Household settings", integrations: "Integrations", notifications: "Reminders", weather: "Weather", audit: "Audit log", intercom: "Intercom", lists: "Lists", chores: "Chores & rewards", meals: "Meals", home: "House care & documents", photos: "Photos", smarthome: "Smart home", assistant: "Assistant" };

export function PermissionMatrix({ overrides }: { overrides: { role: string; module: string; action: string; allowed: boolean }[] }) {
  const router = useRouter();
  const [role, setRole] = useState<(typeof ROLES)[number]>("adult");
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();
  const override = (m: string, a: string) => overrides.find((o) => o.role === role && o.module === m && o.action === a);
  const cycle = (m: string, a: (typeof ACTIONS)[number]) => {
    const o = override(m, a);
    const def = defaultPermission(role as Role, m, a);
    // default -> opposite of default -> back to default
    const next = o ? null : !def;
    start(async () => { const r = await setRolePermission({ role, module: m, action: a, allowed: next }); setError(r.error); router.refresh(); });
  };
  return (
    <div className="space-y-4">
      {error && <Alert tone="danger">{error}</Alert>}
      <div role="tablist" aria-label="Role" className="flex flex-wrap gap-2">
        {ROLES.map((r) => <button key={r} role="tab" aria-selected={role === r} onClick={() => setRole(r)} className={cn("h-11 rounded-full border px-4 text-sm font-semibold", role === r ? "border-accent bg-accent text-accent-ink" : "border-line bg-card")}>{ROLE_LABELS[r]}</button>)}
      </div>
      <Card className="overflow-x-auto p-0">
        <table className="w-full min-w-[640px] text-sm">
          <thead><tr className="border-b border-line text-left text-muted"><th className="p-3 font-semibold">Area</th>{ACTIONS.map((a) => <th key={a} className="p-3 text-center font-semibold capitalize">{a}</th>)}</tr></thead>
          <tbody>
            {MODULES.filter((m) => m !== "assistant").map((m) => (
              <tr key={m} className="border-b border-line last:border-0">
                <th scope="row" className="p-3 text-left font-semibold">{MODULE_LABELS[m] ?? m}</th>
                {ACTIONS.map((a) => {
                  const o = override(m, a);
                  const allowed = o ? o.allowed : defaultPermission(role as Role, m, a);
                  return (
                    <td key={a} className="p-2 text-center">
                      <button type="button" disabled={pending} onClick={() => cycle(m, a)} aria-pressed={allowed}
                        aria-label={`${ROLE_LABELS[role]} ${a} ${MODULE_LABELS[m]}: ${allowed ? "allowed" : "not allowed"}${o ? " (customized)" : ""}`}
                        className={cn("h-10 w-16 rounded-full border text-xs font-semibold", allowed ? "border-ok bg-ok-soft text-ok" : "border-line bg-elevated text-muted", o && "ring-2 ring-warm ring-offset-1")}>
                        {allowed ? "Yes" : "No"}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      <p className="text-sm text-muted">Click a cell to change it. Outlined cells differ from the built-in defaults; click again to reset. Private calendars and private events stay private regardless of these settings.</p>
    </div>
  );
}
