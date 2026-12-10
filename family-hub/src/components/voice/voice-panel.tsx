"use client";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Mic, MicOff, Send, TimerReset, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { runVoiceCommand, type VoiceResult } from "@/modules/voice/actions";
import { isNativeApp, nativeDevice } from "@/lib/devices/native";
import { speakAnnouncement } from "@/lib/devices/speaker";


/** Push-to-talk voice commands with a typed fallback. Replies are shown and spoken. */
export function VoicePanel({ onClose, speak = true }: { onClose: () => void; speak?: boolean }) {
  const router = useRouter();
  const [text, setText] = useState("");
  const [listening, setListening] = useState(false);
  const [reply, setReply] = useState<VoiceResult | null>(null);
  const [heard, setHeard] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [canListen, setCanListen] = useState(false);
  const [pending, start] = useTransition();

  useEffect(() => {
    // Only the Family Hub Android app can listen: it uses Android's on-device recognizer.
    // Browser speech recognition sends audio to an online service, so it isn't used.
    // eslint-disable-next-line react-hooks/set-state-in-effect -- feature detection needs the browser
    setCanListen(isNativeApp());
  }, []);

  const run = useCallback((said: string) => {
    if (!said.trim()) return;
    setHeard(said); setErr(null);
    start(async () => {
      const r = await runVoiceCommand(said);
      setReply(r);
      if (r.timer) addTimer(r.timer.seconds, r.timer.label);
      if (speak) void speakAnnouncement({ text: r.say, chime: false });
      if (r.navigate) { router.push(r.navigate); onClose(); }
      else router.refresh();
    });
  }, [router, onClose, speak]);

  const listen = async () => {
    setErr(null); setReply(null);
    if (isNativeApp()) {
      setListening(true);
      try { run((await nativeDevice.listen({ lang: navigator.language || "en-US" })).text); }
      catch (e) { setErr((e as Error).message); }
      finally { setListening(false); }
    }
  };

  return (
    <div className="space-y-4" data-testid="voice-panel">
      <div className="flex items-center gap-3">
        {canListen ? (
          <Button size="lg" variant={listening ? "danger" : "primary"} disabled={listening} onClick={() => void listen()} aria-label={listening ? "Stop listening" : "Speak a command"}>
            {listening ? <MicOff className="h-6 w-6" /> : <Mic className="h-6 w-6" />}{listening ? "Listening…" : "Tap and speak"}
          </Button>
        ) : <p className="text-sm text-muted">This screen can&apos;t listen. Type a command instead.</p>}
        <Button variant="ghost" className="ml-auto" onClick={onClose} aria-label="Close voice"><X className="h-5 w-5" /></Button>
      </div>
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); run(text); setText(""); }}>
        <Input value={text} onChange={(e) => setText(e.target.value)} placeholder="Or type: add milk to the grocery list" aria-label="Command" maxLength={300} />
        <Button type="submit" disabled={pending || !text.trim()} aria-label="Send command"><Send className="h-4 w-4" /></Button>
      </form>
      {heard && <p className="text-sm text-muted">You said: “{heard}”</p>}
      {err && <p role="alert" className="text-danger">{err}</p>}
      {pending && <p className="text-muted">…</p>}
      {reply && !pending && <p role="status" className="font-display text-2xl" data-testid="voice-reply">{reply.say}</p>}
      <p className="text-xs text-muted">Speaking works in the Family Hub Android app, using the tablet&apos;s offline speech recognition. Everywhere else, type the command.</p>
    </div>
  );
}

/* ---------------- Timers: kept in localStorage (end times), so they survive a reload. ---------------- */
interface Timer { id: string; end: number; label: string | null; total: number }
const KEY = "fh-voice-timers";
const readTimers = (): Timer[] => { try { return JSON.parse(localStorage.getItem(KEY) ?? "[]") as Timer[]; } catch { return []; } };
const writeTimers = (t: Timer[]) => { localStorage.setItem(KEY, JSON.stringify(t)); window.dispatchEvent(new Event("fh-timers")); };
export function addTimer(seconds: number, label: string | null) {
  writeTimers([...readTimers(), { id: crypto.randomUUID(), end: Date.now() + seconds * 1000, label, total: seconds }].slice(-10));
}

/** Running timers with countdowns; when one ends it chimes and speaks until dismissed (or for a minute). */
export function VoiceTimers() {
  const [timers, setTimers] = useState<Timer[]>([]);
  const [now, setNow] = useState(0);
  const announced = useRef(new Set<string>());
  useEffect(() => {
    const load = () => { setTimers(readTimers()); setNow(Date.now()); };
    load();
    window.addEventListener("fh-timers", load);
    window.addEventListener("storage", load);
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => { window.removeEventListener("fh-timers", load); window.removeEventListener("storage", load); clearInterval(t); };
  }, []);
  useEffect(() => {
    for (const t of timers) {
      if (t.end <= now && !announced.current.has(t.id)) {
        announced.current.add(t.id);
        void speakAnnouncement({ text: `${t.label ? `The ${t.label} timer` : "Your timer"} is done.`, chime: true, urgent: true });
      }
      // Ended more than a minute ago: clear it.
      if (t.end + 60_000 < now) writeTimers(readTimers().filter((x) => x.id !== t.id));
    }
  }, [timers, now]);
  if (!timers.length) return null;
  const fmt = (ms: number) => { const s = Math.max(0, Math.ceil(ms / 1000)); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60; return `${h ? `${h}:${String(m).padStart(2, "0")}` : m}:${String(x).padStart(2, "0")}`; };
  return (
    <ul className="fixed bottom-4 left-1/2 z-40 flex -translate-x-1/2 flex-wrap justify-center gap-2" aria-label="Timers">
      {timers.map((t) => {
        const doneT = t.end <= now;
        return (
          <li key={t.id} className={doneT ? "animate-pulse rounded-full bg-danger px-4 py-2 text-lg font-semibold text-white shadow-lg" : "rounded-full bg-card px-4 py-2 text-lg font-semibold shadow-lg"} data-testid="voice-timer">
            <TimerReset className="mr-1 inline h-5 w-5" />{t.label ? `${t.label} ` : ""}{doneT ? "done!" : fmt(t.end - now)}
            <button type="button" className="ml-3 underline" onClick={() => writeTimers(readTimers().filter((x) => x.id !== t.id))} aria-label={`${doneT ? "Dismiss" : "Cancel"} ${t.label ?? ""} timer`.replace("  ", " ")}>{doneT ? "OK" : "Cancel"}</button>
          </li>
        );
      })}
    </ul>
  );
}
