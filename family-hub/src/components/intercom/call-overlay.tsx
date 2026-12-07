"use client";
import { Mic, MicOff, Phone, PhoneOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { useCall } from "./use-call";

const LABEL: Record<string, string> = { starting: "Starting…", ringing: "Ringing…", incoming: "Incoming call", connecting: "Connecting…", connected: "Connected", ended: "" };

/** Full-screen call UI used by both the caller (app or display) and the callee (display). */
export function CallOverlay({ c: call }: { c: ReturnType<typeof useCall> }) {
  const { bindAudio, ...c } = call;
  return (
    <>
      <audio ref={bindAudio} autoPlay playsInline data-testid="intercom-remote-audio" />
      {c.phase !== "idle" && (
        <div role="dialog" aria-modal="true" aria-label="Intercom call" className="fixed inset-0 z-[60] flex flex-col items-center justify-center gap-6 bg-[#141311]/95 p-6 text-center text-[#f1ece3]">
          <p className="text-lg opacity-70">{c.peer.row && c.phase === "incoming" ? (c.peer.row.mode === "dropin" ? "Dropping in" : "Intercom") : "Intercom"}</p>
          <p className="font-display text-5xl">{c.peer.label}</p>
          <p data-testid="call-status" className="text-2xl">{c.phase === "ended" ? c.message ?? "Call ended." : LABEL[c.phase]}</p>
          {c.message && c.phase !== "ended" && <p className="max-w-md text-[#f6c9bd]">{c.message}</p>}
          <div className="mt-4 flex gap-4">
            {c.phase === "incoming" && (
              <>
                <Button size="lg" className="bg-[#3e6b46] text-white" onClick={() => void c.accept()}><Phone className="h-6 w-6" />Answer</Button>
                <Button size="lg" variant="secondary" onClick={c.decline}><PhoneOff className="h-6 w-6" />Decline</Button>
              </>
            )}
            {["starting", "ringing", "connecting", "connected"].includes(c.phase) && (
              <>
                {c.phase === "connected" && <Button size="lg" variant="secondary" aria-pressed={c.muted} onClick={c.toggleMute}>{c.muted ? <MicOff className="h-6 w-6" /> : <Mic className="h-6 w-6" />}{c.muted ? "Unmute" : "Mute"}</Button>}
                <Button size="lg" className="bg-[#b03a2e] text-white" onClick={c.hangup}><PhoneOff className="h-6 w-6" />Hang up</Button>
              </>
            )}
            {c.phase === "ended" && <Button size="lg" variant="secondary" onClick={c.reset}>Close</Button>}
          </div>
        </div>
      )}
    </>
  );
}
