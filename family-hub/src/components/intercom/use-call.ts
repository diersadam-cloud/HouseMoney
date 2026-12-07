"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { realtimeReady } from "@/lib/supabase/browser";
import { createPeer, getMicrophone, makeAnswer, makeOffer, stopAll } from "@/lib/intercom/webrtc";
import { answerCall, endCall, startCall } from "@/modules/intercom/actions";

export type CallPhase = "idle" | "starting" | "ringing" | "incoming" | "connecting" | "connected" | "ended";
export interface CallRow { id: string; status: string; mode: string; offer: string | null; answer: string | null; caller_member_id: string | null; caller_device_id: string | null; callee_device_id: string }

const RING_TIMEOUT_MS = 45_000;

/**
 * One intercom call (either side). Signalling = intercom_calls row (RPCs write,
 * Realtime delivers updates to both participants); media = RTCPeerConnection.
 */
export function useCall() {
  const [phase, setPhase] = useState<CallPhase>("idle");
  const [message, setMessage] = useState<string>();
  const [muted, setMuted] = useState(false);
  const [peer, setPeer] = useState<{ label: string; row: CallRow | null }>({ label: "", row: null });
  const pc = useRef<RTCPeerConnection | null>(null);
  const mic = useRef<MediaStream | null>(null);
  const callId = useRef<string | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);
  const unsub = useRef<(() => void) | null>(null);
  const ringTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const teardown = useCallback((msg?: string) => {
    if (ringTimer.current) clearTimeout(ringTimer.current);
    unsub.current?.();
    unsub.current = null;
    stopAll(pc.current, mic.current);
    pc.current = null;
    mic.current = null;
    callId.current = null;
    if (audio.current) audio.current.srcObject = null;
    setMuted(false);
    setMessage(msg);
    setPhase("ended");
  }, []);

  const watch = useCallback((id: string, onRow: (r: CallRow) => void) => {
    let stop = false;
    let remove = () => {};
    unsub.current = () => { stop = true; remove(); };
    void realtimeReady().then((supabase) => {
      if (stop) return;
      const ch = supabase.channel(`call:${id}`)
        .on("postgres_changes", { event: "UPDATE", schema: "public", table: "intercom_calls", filter: `id=eq.${id}` }, (p) => onRow(p.new as CallRow))
        .subscribe();
      remove = () => void supabase.removeChannel(ch);
    });
  }, []);

  const setupPeer = useCallback(() => {
    const p = createPeer((stream) => {
      if (audio.current) { audio.current.srcObject = stream; void audio.current.play().catch(() => undefined); }
    });
    p.onconnectionstatechange = () => {
      if (p.connectionState === "connected") setPhase("connected");
      if (p.connectionState === "failed") {
        if (callId.current) void endCall(callId.current, "failed");
        teardown("Couldn't connect the audio. Both devices need to be on the same network (or a relay server must be configured).");
      }
    };
    pc.current = p;
    return p;
  }, [teardown]);

  const onEnded = useCallback((r: CallRow) => {
    const reason: Record<string, string> = { declined: "Call declined.", missed: "No answer.", failed: "Call failed.", ended: "Call ended." };
    teardown(reason[r.status] ?? "Call ended.");
  }, [teardown]);

  /** Caller: ring a display. */
  const call = useCallback(async (deviceId: string, label: string, mode: "call" | "dropin" = "call") => {
    setMessage(undefined);
    setPeer({ label, row: null });
    setPhase("starting");
    try {
      mic.current = await getMicrophone();
      const p = setupPeer();
      const offer = await makeOffer(p, mic.current);
      const r = await startCall(deviceId, mode, offer);
      if (r.error || !r.id) { teardown(r.error ?? "Couldn't start the call."); return; }
      callId.current = r.id;
      setPhase("ringing");
      watch(r.id, async (row) => {
        if (row.status === "active" && row.answer && p.signalingState === "have-local-offer") {
          if (ringTimer.current) clearTimeout(ringTimer.current);
          setPhase("connecting");
          await p.setRemoteDescription({ type: "answer", sdp: row.answer });
        } else if (!["ringing", "active"].includes(row.status)) onEnded(row);
      });
      ringTimer.current = setTimeout(() => { if (callId.current) { void endCall(callId.current, "missed"); teardown("No answer."); } }, RING_TIMEOUT_MS);
    } catch (e) {
      teardown((e as Error).message);
    }
  }, [onEnded, setupPeer, teardown, watch]);

  /** Callee: an incoming call row arrived. */
  const incoming = useCallback((row: CallRow, label: string) => {
    if (callId.current) { void endCall(row.id, "declined"); return false; } // busy
    callId.current = row.id;
    setPeer({ label, row });
    setMessage(undefined);
    setPhase("incoming");
    watch(row.id, (r) => { if (!["ringing", "active"].includes(r.status)) onEnded(r); });
    return true;
  }, [onEnded, watch]);

  const accept = useCallback(async () => {
    const row = peer.row;
    if (!row?.offer || !callId.current) return;
    setPhase("connecting");
    try {
      mic.current = await getMicrophone();
      const p = setupPeer();
      const answer = await makeAnswer(p, mic.current, row.offer);
      const r = await answerCall(row.id, answer);
      if (r.error) teardown(r.error);
    } catch (e) {
      void endCall(row.id, "failed");
      teardown((e as Error).message);
    }
  }, [peer.row, setupPeer, teardown]);

  const decline = useCallback(() => { if (callId.current) void endCall(callId.current, "declined"); teardown(); setPhase("idle"); }, [teardown]);
  const hangup = useCallback(() => { if (callId.current) void endCall(callId.current, "ended"); teardown("Call ended."); }, [teardown]);
  const toggleMute = useCallback(() => {
    const next = !muted;
    mic.current?.getAudioTracks().forEach((t) => { t.enabled = !next; });
    setMuted(next);
  }, [muted]);
  const reset = useCallback(() => { setPhase("idle"); setMessage(undefined); }, []);
  const bindAudio = useCallback((el: HTMLAudioElement | null) => { audio.current = el; }, []);

  // Hang up if the page goes away mid-call.
  useEffect(() => {
    const bye = () => { if (callId.current) void endCall(callId.current, "ended"); };
    window.addEventListener("pagehide", bye);
    return () => { window.removeEventListener("pagehide", bye); bye(); stopAll(pc.current, mic.current); unsub.current?.(); };
  }, []);

  return { phase, message, muted, peer, bindAudio, call, incoming, accept, decline, hangup, toggleMute, reset };
}
