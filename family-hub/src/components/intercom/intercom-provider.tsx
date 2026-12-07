"use client";
import { createContext, useContext, useEffect, useRef, useState, useTransition } from "react";
import { Megaphone, X } from "lucide-react";
import { realtimeReady } from "@/lib/supabase/browser";
import { playChime, speak } from "@/lib/intercom/webrtc";
import { replyToMessage } from "@/modules/intercom/actions";
import { useCall, type CallRow } from "./use-call";
import { CallOverlay } from "./call-overlay";
import { cn } from "@/lib/utils";

interface Msg { id: string; body: string; priority: string; speak: boolean; target_all: boolean; target_device_ids: string[]; target_member_ids: string[]; sender_member_id: string | null; sender_device_id: string | null; created_at: string }
export interface IntercomDirectory { members: Record<string, string>; devices: Record<string, string> }
type Ctx = { call: ReturnType<typeof useCall>["call"]; busy: boolean };
const IntercomContext = createContext<Ctx | null>(null);
export const useIntercom = () => useContext(IntercomContext);

export const QUICK_REPLIES = ["On my way", "OK", "Give me 5 minutes", "Can't right now", "Need help"] as const;

/**
 * Mounted once per screen. Receives announcements addressed to this screen/person
 * (Realtime, RLS-filtered) and — on displays — incoming calls; provides `call()`.
 */
export function IntercomProvider({ householdId, deviceId, memberId, directory, kiosk, children }: {
  householdId: string; deviceId: string | null; memberId: string | null; directory: IntercomDirectory; kiosk: boolean; children: React.ReactNode;
}) {
  const c = useCall();
  const { incoming, accept } = c;
  const [queue, setQueue] = useState<Msg[]>([]);
  const senderName = (m: { sender_member_id: string | null; sender_device_id: string | null }) =>
    (m.sender_member_id && directory.members[m.sender_member_id]) || (m.sender_device_id && directory.devices[m.sender_device_id]) || "Someone";

  // Latest handlers, so the Realtime subscription is created once per screen and
  // never torn down by re-renders (a re-created channel can miss events).
  const handlers = useRef<{ onMessage: (m: Msg) => void; onCall: (r: CallRow) => void }>({ onMessage: () => {}, onCall: () => {} });
  useEffect(() => {
    handlers.current = {
      onMessage: (m) => {
        const fromMe = (deviceId && m.sender_device_id === deviceId) || (!deviceId && memberId && m.sender_member_id === memberId);
        const forMe = m.target_all || (deviceId && m.target_device_ids.includes(deviceId)) || (memberId && m.target_member_ids.includes(memberId));
        if (fromMe || !forMe) return;
        setQueue((q) => [...q.filter((x) => x.id !== m.id), m].slice(-5));
        playChime(m.priority === "urgent");
        if (m.speak && kiosk) speak(`${senderName(m)} says: ${m.body}`);
      },
      onCall: (row) => {
        if (row.status !== "ringing") return;
        const label = senderName({ sender_member_id: row.caller_member_id, sender_device_id: row.caller_device_id });
        if (incoming(row, label) && row.mode !== "dropin") playChime();
      },
    };
  });

  useEffect(() => {
    let cleanup = () => {};
    let cancelled = false;
    void realtimeReady().then((supabase) => {
      if (cancelled) return;
      const ch = supabase.channel(`intercom:${deviceId ?? memberId}:${Math.random().toString(36).slice(2)}`)
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "intercom_messages", filter: `household_id=eq.${householdId}` },
          (p) => handlers.current.onMessage(p.new as Msg));
      if (deviceId) {
        ch.on("postgres_changes", { event: "INSERT", schema: "public", table: "intercom_calls", filter: `callee_device_id=eq.${deviceId}` },
          (p) => handlers.current.onCall(p.new as CallRow));
      }
      ch.subscribe();
      cleanup = () => void supabase.removeChannel(ch);
    });
    return () => { cancelled = true; cleanup(); };
  }, [householdId, deviceId, memberId]);

  // Drop-in auto-accept needs the row in state first; accept() reads it.
  useEffect(() => {
    if (c.phase === "incoming" && c.peer.row?.mode === "dropin") void accept();
  }, [c.phase, c.peer.row, accept]);

  // Announcements stay up to 2 minutes unless dismissed.
  useEffect(() => {
    if (!queue.length) return;
    const t = setInterval(() => setQueue((q) => q.filter((m) => Date.now() - new Date(m.created_at).getTime() < 120_000)), 10_000);
    return () => clearInterval(t);
  }, [queue.length]);

  return (
    <IntercomContext.Provider value={{ call: c.call, busy: c.phase !== "idle" && c.phase !== "ended" }}>
      {children}
      <div aria-live="assertive" className={cn("fixed z-50 flex flex-col gap-3", kiosk ? "inset-x-0 top-24 items-center px-4" : "bottom-24 right-4 w-[min(26rem,calc(100vw-2rem))] lg:bottom-6")}>
        {queue.map((m) => <Announcement key={m.id} m={m} from={senderName(m)} kiosk={kiosk} onClose={() => setQueue((q) => q.filter((x) => x.id !== m.id))} />)}
      </div>
      <CallOverlay c={c} />
    </IntercomContext.Provider>
  );
}

function Announcement({ m, from, kiosk, onClose }: { m: Msg; from: string; kiosk: boolean; onClose: () => void }) {
  const [sent, setSent] = useState<string>();
  const [pending, start] = useTransition();
  return (
    <div role="alertdialog" aria-label={`Announcement from ${from}`} data-testid="intercom-announcement"
      className={cn("w-full rounded-3xl border-2 bg-card p-5 shadow-card", kiosk && "max-w-2xl p-7", m.priority === "urgent" ? "border-danger" : "border-accent")}>
      <div className="flex items-start gap-3">
        <Megaphone className={cn("mt-1 h-6 w-6 shrink-0", m.priority === "urgent" ? "text-danger" : "text-accent")} />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-muted">{from}{m.priority === "urgent" && " · Urgent"}</p>
          <p className={cn("mt-1 break-words", kiosk ? "font-display text-4xl" : "text-xl")}>{m.body}</p>
        </div>
        <button type="button" aria-label="Dismiss" onClick={onClose} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full hover:bg-ink/5"><X className="h-5 w-5" /></button>
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        {sent ? <p className="text-sm font-semibold text-ok">Replied “{sent}”</p> : QUICK_REPLIES.map((r) => (
          <button key={r} type="button" disabled={pending} onClick={() => start(async () => { const res = await replyToMessage(m.id, r); if (!res.error) setSent(r); })}
            className={cn("rounded-full border border-line bg-elevated px-4 font-semibold hover:border-accent", kiosk ? "h-14 text-lg" : "h-11 text-sm")}>{r}</button>
        ))}
      </div>
    </div>
  );
}
