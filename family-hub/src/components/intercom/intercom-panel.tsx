"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { DoorOpen, Phone, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/badge";
import { Checkbox, Field, Textarea } from "@/components/ui/field";
import { sendAnnouncement } from "@/modules/intercom/actions";
import { useIntercom } from "./intercom-provider";
import { cn } from "@/lib/utils";

export interface PanelRoom { id: string; name: string; online: boolean; allow_dropin: boolean }
export interface PanelPerson { id: string; name: string }

/** Rooms to call plus an announcement composer. Used on /intercom and in the kiosk dialog. */
export function IntercomPanel({ rooms, people, canSend, canDropIn, kiosk, onDone }: {
  rooms: PanelRoom[]; people: PanelPerson[]; canSend: boolean; canDropIn: boolean; kiosk?: boolean; onDone?: () => void;
}) {
  const intercom = useIntercom();
  const router = useRouter();
  const [body, setBody] = useState("");
  const [all, setAll] = useState(true);
  const [deviceIds, setDeviceIds] = useState<string[]>([]);
  const [memberIds, setMemberIds] = useState<string[]>([]);
  const [urgent, setUrgent] = useState(false);
  const [speakIt, setSpeakIt] = useState(true);
  const [status, setStatus] = useState<{ tone: "ok" | "danger"; text: string }>();
  const [pending, start] = useTransition();
  const toggle = (list: string[], set: (v: string[]) => void, id: string) => set(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);

  const send = () => start(async () => {
    const r = await sendAnnouncement({ body, targetAll: all, deviceIds: all ? [] : deviceIds, memberIds: all ? [] : memberIds, urgent, speak: speakIt });
    if (r.error) { setStatus({ tone: "danger", text: r.error }); return; }
    setStatus({ tone: "ok", text: "Announcement sent." });
    setBody(""); setUrgent(false);
    router.refresh();
    onDone?.();
  });

  const chip = (on: boolean) => cn("inline-flex items-center rounded-full border px-4 font-semibold transition", kiosk ? "h-14 text-lg" : "h-11", on ? "border-accent bg-accent-soft text-ink" : "border-line bg-card text-muted");

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <section aria-labelledby="rooms-h">
        <h2 id="rooms-h" className="mb-3 font-display text-xl">Rooms</h2>
        {rooms.length === 0 ? (
          <p className="text-muted">No rooms yet. Pair a wall display (Settings → Devices) and it becomes a room you can call and announce to.</p>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2">
            {rooms.map((r) => (
              <li key={r.id} className="rounded-2xl border border-line bg-card p-4" data-testid={`room-${r.name}`}>
                <div className="flex items-center gap-2">
                  <span aria-hidden className={cn("h-2.5 w-2.5 rounded-full", r.online ? "bg-ok" : "bg-ink/20")} />
                  <p className="min-w-0 flex-1 truncate font-semibold">{r.name}</p>
                  <span className="text-xs text-muted">{r.online ? "Online" : "Offline"}</span>
                </div>
                {intercom && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button size={kiosk ? "lg" : "md"} disabled={!canSend || !r.online || intercom.busy} onClick={() => { onDone?.(); void intercom.call(r.id, r.name, "call"); }}>
                      <Phone className="h-4 w-4" />Call
                    </Button>
                    {r.allow_dropin && canDropIn && (
                      <Button variant="secondary" size={kiosk ? "lg" : "md"} disabled={!r.online || intercom.busy} onClick={() => { onDone?.(); void intercom.call(r.id, r.name, "dropin"); }}>
                        <DoorOpen className="h-4 w-4" />Drop in
                      </Button>
                    )}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
        <p className="mt-3 text-sm text-muted">Calls are live audio between devices on your home network. Drop in connects without the room answering — adults only, and only for rooms that allow it.</p>
      </section>

      {canSend && (
        <section aria-labelledby="announce-h">
          <h2 id="announce-h" className="mb-3 font-display text-xl">Announce</h2>
          <div className="space-y-4">
            <Field id="announce-body" label="Message">
              {(a) => <Textarea {...a} rows={kiosk ? 2 : 3} maxLength={500} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Dinner's ready!" className={kiosk ? "text-xl" : undefined} />}
            </Field>
            <fieldset>
              <legend className="mb-2 text-sm font-semibold">Who should hear it</legend>
              <div className="flex flex-wrap gap-2">
                <button type="button" aria-pressed={all} className={chip(all)} onClick={() => setAll(true)}>Everyone</button>
                {rooms.map((r) => (
                  <button key={r.id} type="button" aria-pressed={!all && deviceIds.includes(r.id)} className={chip(!all && deviceIds.includes(r.id))} onClick={() => { setAll(false); toggle(deviceIds, setDeviceIds, r.id); }}>{r.name}</button>
                ))}
                {people.map((p) => (
                  <button key={p.id} type="button" aria-pressed={!all && memberIds.includes(p.id)} className={chip(!all && memberIds.includes(p.id))} onClick={() => { setAll(false); toggle(memberIds, setMemberIds, p.id); }}>{p.name}</button>
                ))}
              </div>
            </fieldset>
            <div className="flex flex-wrap gap-x-6 gap-y-2">
              <Checkbox label="Urgent" checked={urgent} onChange={(e) => setUrgent(e.target.checked)} />
              <Checkbox label="Read aloud on displays" checked={speakIt} onChange={(e) => setSpeakIt(e.target.checked)} />
            </div>
            {status && <Alert tone={status.tone}>{status.text}</Alert>}
            <Button size={kiosk ? "lg" : "md"} disabled={pending || !body.trim() || (!all && !deviceIds.length && !memberIds.length)} onClick={send}>
              <Send className="h-4 w-4" />{pending ? "Sending…" : "Send announcement"}
            </Button>
          </div>
        </section>
      )}
    </div>
  );
}
