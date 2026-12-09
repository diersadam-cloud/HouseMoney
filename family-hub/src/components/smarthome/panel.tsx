"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Lock, LockOpen, Minus, Plus, Power, Play, ArrowUp, ArrowDown, Square, Sparkles, Thermometer, Lightbulb } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Alert, Badge } from "@/components/ui/badge";
import { controlSmartEntity } from "@/modules/smarthome/actions";
import type { PanelEntity } from "@/lib/smarthome/panel";
import { cn } from "@/lib/utils";

/** Device tiles grouped by room. `canControl` false shows states only. */
export function SmartPanelView({ entities, canControl, isAdult, large }: { entities: PanelEntity[]; canControl: boolean; isAdult: boolean; large?: boolean }) {
  const rooms = [...new Set(entities.map((e) => e.room ?? ""))].sort((a, b) => (a === "" ? 1 : b === "" ? -1 : a.localeCompare(b)));
  if (!entities.length) return <p className="text-muted">No devices to show yet.</p>;
  return (
    <div className="space-y-5">
      {rooms.map((room) => (
        <section key={room || "other"} aria-label={room || "Other"}>
          <h3 className="mb-2 font-display text-lg">{room || "Other"}</h3>
          <ul className={cn("grid gap-3", large ? "sm:grid-cols-2 xl:grid-cols-3" : "sm:grid-cols-2 lg:grid-cols-3")}>
            {entities.filter((e) => (e.room ?? "") === room).map((e) => <Tile key={e.id} e={e} canControl={canControl} isAdult={isAdult} />)}
          </ul>
        </section>
      ))}
    </div>
  );
}

function Tile({ e, canControl, isAdult }: { e: PanelEntity; canControl: boolean; isAdult: boolean }) {
  const router = useRouter();
  const [err, setErr] = useState<string>();
  const [label, setLabel] = useState<string>();
  const [pending, start] = useTransition();
  const [confirmUnlock, setConfirmUnlock] = useState(false);
  const run = (op: string, value?: number) => start(async () => {
    const r = await controlSmartEntity(e.id, op, value);
    if (r.error) { setErr(r.error); return; }
    setErr(undefined); setLabel(r.state); setConfirmUnlock(false); router.refresh();
  });
  const on = e.state === "on" || e.state === "open" || e.state === "unlocked" || e.state === "playing";
  const unavailable = e.state === "unavailable";
  const target = typeof e.attrs.temperature === "number" ? e.attrs.temperature : null;
  const can = canControl && !unavailable && !pending;
  const Icon = e.domain === "lock" ? (e.state === "locked" ? Lock : LockOpen) : e.domain === "climate" ? Thermometer : e.domain === "scene" || e.domain === "script" ? Sparkles : e.domain === "light" ? Lightbulb : Power;
  return (
    <li className={cn("rounded-2xl border p-3", on ? "border-warm/50 bg-warm/10" : "border-line bg-card")} data-testid={`smart-${e.name}`}>
      <div className="flex items-center gap-3">
        <span aria-hidden className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-ink/5"><Icon className="h-5 w-5" /></span>
        <div className="min-w-0 flex-1">
          <p className="break-words font-semibold">{e.name}{e.adultsOnly && <Badge tone="neutral" className="ml-2">Adults</Badge>}</p>
          <p className="text-sm text-muted" data-testid="smart-state">{label ?? e.label}</p>
        </div>
      </div>
      {err && <Alert tone="danger" className="mt-2">{err}</Alert>}
      {canControl && e.ops.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-2">
          {e.ops.includes("toggle") && <Button size="sm" variant={on ? "primary" : "secondary"} disabled={!can} aria-label={`${on ? "Turn off" : "Turn on"} ${e.name}`} onClick={() => run(on ? "off" : "on")}>{on ? "Turn off" : "Turn on"}</Button>}
          {e.ops.includes("activate") && <Button size="sm" disabled={!can} aria-label={`Run ${e.name}`} onClick={() => run("activate")}><Play className="h-4 w-4" />Run</Button>}
          {e.ops.includes("lock") && e.state !== "locked" && <Button size="sm" disabled={!can} aria-label={`Lock ${e.name}`} onClick={() => run("lock")}><Lock className="h-4 w-4" />Lock</Button>}
          {e.ops.includes("unlock") && e.state === "locked" && isAdult && (confirmUnlock
            ? <><Button size="sm" variant="danger" disabled={!can} onClick={() => run("unlock")}>Yes, unlock</Button><Button size="sm" variant="secondary" onClick={() => setConfirmUnlock(false)}>Cancel</Button></>
            : <Button size="sm" variant="secondary" disabled={!can} aria-label={`Unlock ${e.name}`} onClick={() => setConfirmUnlock(true)}><LockOpen className="h-4 w-4" />Unlock</Button>)}
          {e.ops.includes("open") && isAdult && <Button size="sm" variant="secondary" disabled={!can} aria-label={`Open ${e.name}`} onClick={() => run("open")}><ArrowUp className="h-4 w-4" />Open</Button>}
          {e.ops.includes("close") && <Button size="sm" variant="secondary" disabled={!can} aria-label={`Close ${e.name}`} onClick={() => run("close")}><ArrowDown className="h-4 w-4" />Close</Button>}
          {e.ops.includes("stop") && <Button size="sm" variant="secondary" disabled={!can} aria-label={`Stop ${e.name}`} onClick={() => run("stop")}><Square className="h-4 w-4" />Stop</Button>}
          {e.ops.includes("play_pause") && <Button size="sm" variant="secondary" disabled={!can} aria-label={`Play or pause ${e.name}`} onClick={() => run("play_pause")}><Play className="h-4 w-4" />Play/pause</Button>}
          {e.ops.includes("set_temperature") && target != null && (
            <span className="flex items-center gap-2">
              <Button size="sm" variant="secondary" disabled={!can} aria-label={`Cooler ${e.name}`} onClick={() => run("set_temperature", target - 0.5)}><Minus className="h-4 w-4" /></Button>
              <span className="w-14 text-center font-display text-lg">{target}°</span>
              <Button size="sm" variant="secondary" disabled={!can} aria-label={`Warmer ${e.name}`} onClick={() => run("set_temperature", target + 0.5)}><Plus className="h-4 w-4" /></Button>
            </span>
          )}
        </div>
      )}
    </li>
  );
}
