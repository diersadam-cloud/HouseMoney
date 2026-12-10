"use client";
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { FileUp, Home, RefreshCw, Unplug } from "lucide-react";
import { Card, CardHeader, EmptyState } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Alert, Badge } from "@/components/ui/badge";
import { Field, Input, Select } from "@/components/ui/field";
import { disconnectIntegration, importIcsFile } from "@/modules/integrations/actions";
import { checkHomeAssistant } from "@/modules/smarthome/actions";
import { MEMBER_COLORS } from "@/lib/utils";

interface Integ { id: string; provider: string; display_name: string; account_label: string | null; status: string; last_success_at: string | null; last_error: string | null }
interface Health { check_key: string; status: string; detail: string | null; corrective_action: string | null; checked_at: string; latency_ms: number | null }

const STATUS_TONE: Record<string, "ok" | "warning" | "danger" | "info" | "neutral"> = { connected: "ok", degraded: "warning", error: "danger", auth_expired: "danger", config_required: "info", disconnected: "neutral" };
const STATUS_LABEL: Record<string, string> = { connected: "Connected", degraded: "Degraded", error: "Error", auth_expired: "New token needed", config_required: "Setup needed", disconnected: "Disconnected" };
const when = (s: string | null) => (s ? new Date(s).toLocaleString() : "never");

/** Local-network integrations (Home Assistant), their real health checks, and .ics file import. */
export function IntegrationsManager(p: { integrations: Integ[]; health: Health[]; calendars: { id: string; name: string }[]; canManage: boolean; canImport: boolean }) {
  const router = useRouter();
  const [msg, setMsg] = useState<{ tone: "ok" | "danger"; text: string }>();
  const [pending, start] = useTransition();
  const [target, setTarget] = useState(p.calendars[0]?.id ?? "new");
  const form = useRef<HTMLFormElement>(null);
  const run = (fn: () => Promise<{ error?: string; message?: string }>, after?: () => void) => start(async () => {
    const r = await fn();
    setMsg(r.error ? { tone: "danger", text: r.error } : r.message ? { tone: "ok", text: r.message } : undefined);
    if (!r.error) after?.();
    router.refresh();
  });
  return (
    <div className="space-y-6">
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      <section>
        <h2 className="mb-3 text-2xl">Home network</h2>
        {p.integrations.length === 0 ? (
          <EmptyState icon={<Home />} title="Home Assistant isn't connected">
            {p.canManage ? <>Connect it from <a className="font-semibold text-accent underline" href="/smart-home">Smart home</a> to control devices and show the weather.</> : "A household admin can connect it."}
          </EmptyState>
        ) : (
          <ul className="grid gap-3 md:grid-cols-2">{p.integrations.map((i) => (
            <li key={i.id}><Card className="flex h-full flex-col gap-2 p-5" data-testid={`integration-${i.provider}`}>
              <CardHeader title={i.display_name} icon={<Home className="h-4 w-4" />} action={<Badge tone={STATUS_TONE[i.status] ?? "neutral"}>{STATUS_LABEL[i.status] ?? i.status}</Badge>} />
              <p className="text-sm text-muted">{i.account_label} · last success {when(i.last_success_at)}</p>
              {i.last_error && i.status !== "connected" && <Alert tone="danger">{i.last_error}</Alert>}
              {p.canManage && (
                <div className="mt-auto flex flex-wrap gap-2">
                  <Button size="sm" variant="secondary" disabled={pending} onClick={() => run(() => checkHomeAssistant())}><RefreshCw className="h-4 w-4" />Check now</Button>
                  <Button size="sm" variant="secondary" asChild><a href="/smart-home">Choose devices</a></Button>
                  <Button size="sm" variant="ghost" className="text-danger" onClick={() => {
                    const typed = prompt(`Disconnect “${i.display_name}”? The stored token and the device list are removed; nothing changes in Home Assistant. Type DISCONNECT to confirm.`);
                    if (typed) run(() => disconnectIntegration(i.id, typed.trim()));
                  }}><Unplug className="h-4 w-4" />Disconnect</Button>
                </div>
              )}
            </Card></li>
          ))}</ul>
        )}
      </section>

      {p.canImport && (
        <section>
          <h2 className="mb-3 text-2xl">Import a calendar file</h2>
          <Card className="p-5">
            <p className="mb-3 text-sm text-muted">Bring in events from an <strong>.ics</strong> file exported from another calendar or saved from a school or club website (copied over on a USB stick or from a phone). Importing an updated file again updates the same events instead of duplicating them.</p>
            <form ref={form} className="grid gap-3 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget); run(() => importIcsFile(f), () => form.current?.reset()); }}>
              <Field id="ics-file" label="File (.ics, up to 5 MB)">{(a) => <Input {...a} name="file" type="file" accept=".ics,text/calendar" required />}</Field>
              <Field id="ics-cal" label="Add to">{(a) => (
                <Select {...a} name="calendarId" value={target} onChange={(e) => setTarget(e.target.value)}>
                  {p.calendars.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  <option value="new">A new calendar…</option>
                </Select>
              )}</Field>
              {target === "new" && <>
                <Field id="ics-name" label="New calendar name" optional>{(a) => <Input {...a} name="name" maxLength={80} placeholder="From the file" />}</Field>
                <Field id="ics-vis" label="Who can see it">{(a) => <Select {...a} name="visibility" defaultValue="household"><option value="household">Everyone</option><option value="adults">Adults</option><option value="private">Only me</option></Select>}</Field>
                <input type="hidden" name="color" value={MEMBER_COLORS[3] ?? "#3a5f86"} />
              </>}
              <div className="sm:col-span-2"><Button type="submit" disabled={pending}><FileUp className="h-4 w-4" />{pending ? "Importing…" : "Import"}</Button></div>
            </form>
          </Card>
        </section>
      )}

      <section>
        <h2 className="mb-3 text-2xl">Latest checks</h2>
        {p.health.length === 0 ? <p className="text-muted">No checks have run yet. The worker checks every hour.</p> : (
          <ul className="space-y-2" data-testid="health">{p.health.map((h) => (
            <li key={h.check_key} className="flex flex-wrap items-center gap-2 rounded-xl border border-line bg-card px-4 py-2 text-sm">
              <Badge tone={STATUS_TONE[h.status] ?? "neutral"}>{STATUS_LABEL[h.status] ?? h.status}</Badge>
              <span className="font-semibold">{h.check_key === "weather" ? "Weather (Home Assistant)" : h.check_key.startsWith("integration:") ? "Home Assistant" : h.check_key}</span>
              <span className="text-muted">{h.detail}</span>
              <span className="ml-auto text-xs text-muted">{when(h.checked_at)}</span>
              {h.corrective_action && h.status !== "connected" && <span className="w-full text-xs">{h.corrective_action}</span>}
            </li>
          ))}</ul>
        )}
      </section>
    </div>
  );
}
