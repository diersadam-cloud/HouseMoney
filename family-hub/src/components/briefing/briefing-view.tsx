"use client";
import { useEffect, useState } from "react";
import { Volume2, VolumeX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { speak } from "@/lib/intercom/webrtc";
import type { Briefing } from "@/lib/briefing/build";
import { cn } from "@/lib/utils";

export function BriefingView({ b, large }: { b: Briefing; large?: boolean }) {
  const [speaking, setSpeaking] = useState(false);
  const [canSpeak, setCanSpeak] = useState(false);
  useEffect(() => {
    // Decided after hydration so the server and browser render the same HTML.
    // eslint-disable-next-line react-hooks/set-state-in-effect -- browser feature detection
    setCanSpeak("speechSynthesis" in window);
    return () => { if (typeof speechSynthesis !== "undefined") speechSynthesis.cancel(); };
  }, []);
  return (
    <div data-testid="briefing">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className={cn("flex-1 font-display", large ? "text-5xl" : "text-3xl")}>{b.greeting}</h2>
        {canSpeak && (
          <Button variant="secondary" onClick={() => {
            if (speaking) { speechSynthesis.cancel(); setSpeaking(false); return; }
            speak(b.speech); setSpeaking(true);
            const poll = setInterval(() => { if (!speechSynthesis.speaking) { setSpeaking(false); clearInterval(poll); } }, 500);
          }}>{speaking ? <><VolumeX className="h-5 w-5" />Stop</> : <><Volume2 className="h-5 w-5" />Read aloud</>}</Button>
        )}
      </div>
      <div className={cn("mt-6 grid gap-4", large ? "md:grid-cols-2 xl:grid-cols-3" : "sm:grid-cols-2")}>
        {b.sections.map((s) => (
          <section key={s.key} aria-label={s.title} className="rounded-3xl bg-elevated p-5">
            <h3 className={cn("mb-2 font-semibold uppercase tracking-wide text-muted", large ? "text-base" : "text-sm")}>{s.title}</h3>
            <ul className={cn("space-y-1", large ? "text-2xl" : "text-lg")}>{s.lines.map((l, i) => <li key={i}>{l}</li>)}</ul>
          </section>
        ))}
      </div>
    </div>
  );
}

/** Full-screen briefing for wall displays. Fetches fresh data each time it opens. */
export function BriefingOverlay({ open, autoSpeak, onClose }: { open: boolean; autoSpeak: boolean; onClose: () => void }) {
  const [b, setB] = useState<Briefing | null>(null);
  const [err, setErr] = useState(false);
  useEffect(() => {
    if (!open) return;
    let alive = true;
    fetch("/api/briefing", { cache: "no-store" }).then((r) => (r.ok ? r.json() : Promise.reject(r))).then((x: Briefing) => {
      if (!alive) return;
      setB(x); setErr(false);
      if (autoSpeak) speak(x.speech);
    }).catch(() => alive && setErr(true));
    // Closes by itself after 3 minutes so the display returns to the dashboard.
    const t = setTimeout(onClose, 180_000);
    return () => { alive = false; clearTimeout(t); if (typeof speechSynthesis !== "undefined") speechSynthesis.cancel(); };
  }, [open, autoSpeak, onClose]);
  if (!open) return null;
  return (
    <div role="dialog" aria-modal="true" aria-label="Morning briefing" className="fixed inset-0 z-[55] overflow-y-auto bg-bg p-6 sm:p-10">
      <div className="mx-auto max-w-[1800px]">
        <div className="mb-4 flex justify-end"><Button size="lg" variant="secondary" onClick={onClose}>Close</Button></div>
        {err ? <p className="text-2xl text-muted">The briefing couldn&apos;t load. Check the connection and try again.</p> : b ? <BriefingView b={b} large /> : <p className="text-2xl text-muted">Loading…</p>}
      </div>
    </div>
  );
}
