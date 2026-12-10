"use client";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Delete, Expand, LogOut, Mic, Newspaper, Radio, Shrink, UserRound, WifiOff } from "lucide-react";
import { BriefingOverlay } from "@/components/briefing/briefing-view";
import { DeviceAgent, useDeviceAgent } from "./device-agent";
import { KioskExit } from "./kiosk-exit";
import { localMinutes, targetBrightness } from "@/lib/devices/policy";
import { isNativeApp } from "@/lib/devices/native";
import { BirthdayBanner, BirthdayTakeover, type BirthdayToday } from "@/components/celebrate/birthday";
import { SeasonalDecor } from "@/components/brand/seasonal";
import type { Season } from "@/lib/theme/seasons";
import { IntercomPanel, type PanelPerson, type PanelRoom } from "@/components/intercom/intercom-panel";
import { LiveRefresh } from "@/components/shell/live-refresh";
import { MemberAvatar } from "@/components/ui/avatar";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Alert } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { inWindow, type DeviceSettings } from "@/lib/settings";
import { endProfileSession, startProfileSession } from "@/modules/devices/actions";
import { cn } from "@/lib/utils";
import { PhotoFrame } from "./photo-frame";
import { serverNow } from "@/lib/devices/clock";
import { VoicePanel, VoiceTimers } from "@/components/voice/voice-panel";

interface Profile { id: string; name: string; color: string; emoji: string | null; role: string; hasPin: boolean }
const ADULT = new Set(["owner", "admin", "adult"]);

export function KioskShell(props: Parameters<typeof KioskInner>[0]) {
  return props.isDevice ? <DeviceAgent tz={props.tz} refreshRequestedAt={props.refreshRequestedAt}><KioskInner {...props} /></DeviceAgent> : <KioskInner {...props} />;
}

function KioskInner(props: {
  householdId: string; householdName: string; tz: string; clock24h: boolean; isDevice: boolean; deviceName: string | null;
  settings: DeviceSettings; refreshRequestedAt: string | null; profiles: Profile[]; active: { id: string; name: string } | null;
  screensaverEvents: { id: string; title: string; when: string; color: string }[]; children: React.ReactNode;
  intercom: { rooms: PanelRoom[]; people: PanelPerson[]; canSend: boolean } | null;
  birthdaysToday: BirthdayToday[]; today: string; season: Season | null;
  framePhotos: { id: string; caption: string | null }[];
}) {
  const { settings: s, tz } = props;
  const router = useRouter();
  const [status, setStatus] = useState<"live" | "connecting" | "offline">("connecting");
  const [idle, setIdle] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const [shift, setShift] = useState({ x: 0, y: 0 });
  const [picker, setPicker] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [intercomOpen, setIntercomOpen] = useState(false);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const closeVoice = useCallback(() => setVoiceOpen(false), []);
  const [briefing, setBriefing] = useState(false);
  const [briefingSpoken, setBriefingSpoken] = useState(false); // auto-opened → read aloud if enabled
  const closeBriefing = useCallback(() => { setBriefing(false); setBriefingSpoken(false); }, []);

  // Scheduled morning briefing: opens once per local day at the display's briefing time.
  useEffect(() => {
    if (!props.isDevice || !s.briefingTime) return;
    const p = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(now);
    const get = (t: string) => p.find((x) => x.type === t)?.value ?? "";
    const day = `${get("year")}-${get("month")}-${get("day")}`, hhmm = `${get("hour")}:${get("minute")}`;
    const key = `fh-briefing-shown:${day}`;
    // Within 10 minutes after the set time (covers a display that was asleep or reloading).
    const [bh, bm] = s.briefingTime.split(":").map(Number) as [number, number];
    const mins = Number(get("hour")) * 60 + Number(get("minute")) - (bh * 60 + bm);
    if (mins >= 0 && mins < 10 && localStorage.getItem(key) !== "1" && hhmm) {
      localStorage.setItem(key, "1");
      // eslint-disable-next-line react-hooks/set-state-in-effect -- opening is driven by the clock tick
      setBriefingSpoken(true);
      setBriefing(true);
    }
  }, [now, props.isDevice, s.briefingTime, tz]);
  const lastActivity = useRef(0);
  const [frameFailed, setFrameFailed] = useState(false); // every photo failed (e.g. offline) → clock
  const onFrameEmpty = useCallback(() => setFrameFailed(true), []);

  // Clock tick for dim/sleep windows and the screensaver.
  // Uses the server's clock (measured each heartbeat): tablets on the home network may not sync their own.
  useEffect(() => {
    const tick = () => setNow(serverNow());
    const t = setInterval(tick, 15_000);
    window.addEventListener("fh-clock", tick);
    return () => { clearInterval(t); window.removeEventListener("fh-clock", tick); };
  }, []);

  // Idle detection -> screensaver.
  useEffect(() => {
    lastActivity.current = Date.now();
    const wake = () => { lastActivity.current = Date.now(); setIdle(false); };
    const evs = ["pointerdown", "keydown", "touchstart", "wheel"] as const;
    evs.forEach((e) => window.addEventListener(e, wake, { passive: true }));
    const t = setInterval(() => {
      if (s.screensaverAfterMinutes > 0 && Date.now() - lastActivity.current > s.screensaverAfterMinutes * 60_000) setIdle(true);
    }, 5_000);
    return () => { evs.forEach((e) => window.removeEventListener(e, wake)); clearInterval(t); };
  }, [s.screensaverAfterMinutes]);

  // Burn-in protection: drift content by a few pixels every 10 minutes.
  useEffect(() => {
    if (!s.burnInShift) return;
    const t = setInterval(() => setShift({ x: Math.round(Math.random() * 8 - 4), y: Math.round(Math.random() * 8 - 4) }), 10 * 60_000);
    return () => clearInterval(t);
  }, [s.burnInShift]);

  // Screen wake lock (re-acquired when the page becomes visible again).
  useEffect(() => {
    if (!s.keepAwake || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    const acquire = async () => { try { if (document.visibilityState === "visible") lock = await navigator.wakeLock.request("screen"); } catch { /* not permitted */ } };
    void acquire();
    document.addEventListener("visibilitychange", acquire);
    return () => { document.removeEventListener("visibilitychange", acquire); void lock?.release(); };
  }, [s.keepAwake]);



  useEffect(() => {
    const onFs = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);

  const dimmed = inWindow(now, tz, s.dimStart, s.dimEnd);
  const asleep = inWindow(now, tz, s.sleepStart, s.sleepEnd);
  const onStatus = useCallback((x: "live" | "connecting" | "offline") => setStatus(x), []);
  const time = now.toLocaleTimeString("en-US", { timeZone: tz, hour: "numeric", minute: "2-digit", hour12: !props.clock24h });
  const date = now.toLocaleDateString("en-US", { timeZone: tz, weekday: "long", month: "long", day: "numeric" });

  return (
    <div className="relative min-h-dvh overflow-hidden bg-bg" data-kiosk>
      <LiveRefresh householdId={props.householdId} intervalMs={2 * 60_000} onStatus={onStatus} />
      <div className="mx-auto max-w-[2200px] p-4 transition-transform duration-[3000ms] sm:p-6" style={{ transform: `translate(${shift.x}px, ${shift.y}px)` }}>
        <header className="mb-4 flex items-center gap-3">
          <p className="font-display text-2xl">{props.householdName}</p>
          <SeasonalDecor season={props.season} large />
          {status === "offline" && <span role="status" className="inline-flex items-center gap-1.5 rounded-full bg-warning-soft px-3 py-1 text-sm font-semibold text-warning"><WifiOff className="h-4 w-4" />Offline — showing last update</span>}
          <BirthdayBanner people={props.birthdaysToday} />
          <span className="flex-1" />
          <Button variant="secondary" onClick={() => setBriefing(true)}><Newspaper className="h-5 w-5" />Briefing</Button>
          <Button variant="secondary" onClick={() => setVoiceOpen(true)}><Mic className="h-5 w-5" />Voice</Button>
          {props.intercom && (
            <Button variant="secondary" onClick={() => setIntercomOpen(true)}><Radio className="h-5 w-5" />Intercom</Button>
          )}
          {props.active ? (
            <>
              <Button variant="secondary" onClick={() => router.push("/home")}><UserRound className="h-5 w-5" />{props.active.name}</Button>
              <Button variant="ghost" onClick={() => void endProfileSession().then(() => router.refresh())}><LogOut className="h-5 w-5" />Done</Button>
            </>
          ) : props.profiles.length > 0 ? (
            <Button variant="secondary" onClick={() => setPicker(true)}><UserRound className="h-5 w-5" />Who&apos;s here?</Button>
          ) : !props.isDevice ? (
            <Button variant="ghost" onClick={() => router.push("/home")}>Exit display mode</Button>
          ) : null}
          <Button variant="ghost" size="icon" aria-label={fullscreen ? "Exit full screen" : "Full screen"} onClick={() => (fullscreen ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => undefined)}>
            {fullscreen ? <Shrink className="h-5 w-5" /> : <Expand className="h-5 w-5" />}
          </Button>
        </header>
        {props.children}
      </div>

      {props.isDevice && <BirthdayTakeover people={props.birthdaysToday} today={props.today} />}
      <Dialog open={voiceOpen} onOpenChange={setVoiceOpen}>
        {voiceOpen && <DialogContent title="Voice"><VoicePanel onClose={closeVoice} /></DialogContent>}
      </Dialog>
      <VoiceTimers />
      <BriefingOverlay open={briefing} autoSpeak={briefingSpoken && s.briefingSpeak} onClose={closeBriefing} />

      {props.intercom && (
        <Dialog open={intercomOpen} onOpenChange={setIntercomOpen}>
          <DialogContent title="Intercom" description="Call another room or make an announcement." wide>
            <IntercomPanel rooms={props.intercom.rooms} people={props.intercom.people} canSend={props.intercom.canSend}
              canDropIn={Boolean(props.active && props.profiles.some((p) => p.id === props.active?.id && ADULT.has(p.role)))} kiosk onDone={() => setIntercomOpen(false)} />
          </DialogContent>
        </Dialog>
      )}

      {dimmed && !asleep && <div aria-hidden className="pointer-events-none fixed inset-0 z-40 bg-black transition-opacity" style={{ opacity: s.dimLevel }} />}
      {props.isDevice && <PolicyNightOverlay tz={tz} now={now} />}
      {props.isDevice && <KioskExit admins={props.profiles.filter((p) => p.role === "owner" || p.role === "admin").map((p) => ({ id: p.id, name: p.name }))} />}

      {(idle || asleep) && (
        <button type="button" aria-label="Wake screen" onClick={() => { lastActivity.current = Date.now(); setIdle(false); }}
          className={cn("fixed inset-0 z-50 flex cursor-default flex-col items-center justify-center text-center", asleep ? "bg-black" : "bg-[#141311] text-[#f1ece3]")}>
          {!asleep && s.screensaverPhotos && props.framePhotos.length > 0 && !frameFailed && (
            <PhotoFrame photos={props.framePhotos} seconds={s.photoSeconds} time={time} date={date} seed={`${props.deviceName ?? "preview"}:${props.today}`} onEmpty={onFrameEmpty} />
          )}
          {!asleep && !(s.screensaverPhotos && props.framePhotos.length > 0 && !frameFailed) && (
            <div style={{ transform: `translate(${shift.x * 6}px, ${shift.y * 6}px)` }} className="transition-transform duration-[3000ms]">
              <p className="font-display text-[clamp(4rem,14vw,12rem)] leading-none tabular-nums">{time}</p>
              <p className="mt-4 text-2xl opacity-80">{date}</p>
              {s.screensaverShowsEvents && props.screensaverEvents.length > 0 && (
                <ul className="mx-auto mt-10 max-w-xl space-y-3 text-left text-xl">
                  {props.screensaverEvents.map((e) => <li key={e.id} className="flex items-center gap-3"><span className="h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: e.color }} /><span className="w-28 shrink-0 opacity-70">{e.when}</span><span className="truncate">{e.title}</span></li>)}
                </ul>
              )}
            </div>
          )}
        </button>
      )}

      <Dialog open={picker} onOpenChange={setPicker}>
        {picker && <ProfilePicker profiles={props.profiles} onDone={() => { setPicker(false); router.push("/home"); }} />}
      </Dialog>
    </div>
  );
}

function ProfilePicker({ profiles, onDone }: { profiles: Profile[]; onDone: () => void }) {
  const [who, setWho] = useState<Profile | null>(null);
  const [pin, setPin] = useState("");
  const [err, setErr] = useState<string>();
  const [pending, start] = useTransition();
  const submit = (p: Profile, code: string | null) => start(async () => {
    const r = await startProfileSession(p.id, code);
    if (r.needsPin) { setWho(p); setErr(undefined); return; }
    if (r.error) { setErr(r.error); setPin(""); return; }
    onDone();
  });
  const choose = (p: Profile) => {
    setErr(undefined); setPin("");
    if (ADULT.has(p.role) || p.hasPin) { setWho(p); if (ADULT.has(p.role) && !p.hasPin) setErr(`${p.name} needs to set a PIN (Family → Set PIN) before using this display.`); }
    else submit(p, null);
  };
  return (
    <DialogContent title={who ? `Hi ${who.name}` : "Who's here?"} description={who ? "Enter your PIN" : "Pick your profile to see your own schedule and make changes."}>
      {err && <Alert tone="danger" className="mb-4">{err}</Alert>}
      {!who ? (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {profiles.map((p) => (
            <li key={p.id}>
              <button type="button" disabled={pending} onClick={() => choose(p)} className="flex w-full flex-col items-center gap-2 rounded-2xl border border-line bg-card p-4 hover:border-accent">
                <MemberAvatar name={p.name} color={p.color} emoji={p.emoji} size="xl" />
                <span className="font-semibold">{p.name}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <div className="space-y-4">
          <p aria-live="polite" className="text-center font-mono text-4xl tracking-[0.5em]" data-testid="pin-dots">{"•".repeat(pin.length) || " "}</p>
          <div className="mx-auto grid max-w-xs grid-cols-3 gap-3">
            {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((k) => <PinKey key={k} label={k} onClick={() => pin.length < 8 && setPin(pin + k)} />)}
            <PinKey label="Back" icon={<Delete className="h-6 w-6" />} onClick={() => setPin(pin.slice(0, -1))} />
            <PinKey label="0" onClick={() => pin.length < 8 && setPin(pin + "0")} />
            <button type="button" disabled={pin.length < 4 || pending} onClick={() => submit(who, pin)} className="h-16 rounded-2xl bg-accent text-lg font-semibold text-accent-ink disabled:opacity-50">OK</button>
          </div>
          <Button variant="ghost" className="w-full" onClick={() => { setWho(null); setPin(""); setErr(undefined); }}>Someone else</Button>
        </div>
      )}
    </DialogContent>
  );
}

function PinKey({ label, icon, onClick }: { label: string; icon?: React.ReactNode; onClick: () => void }) {
  return <button type="button" aria-label={label} onClick={onClick} className="flex h-16 items-center justify-center rounded-2xl border border-line bg-card text-2xl font-semibold active:bg-accent-soft">{icon ?? label}</button>;
}

/** On a plain browser the policy's night brightness is simulated with a dim, warm overlay. */
function PolicyNightOverlay({ tz, now }: { tz: string; now: Date }) {
  const { policy } = useDeviceAgent();
  if (isNativeApp()) return null; // the Android app sets real brightness
  const b = targetBrightness(policy, localMinutes(now, tz));
  if (!b.night) return null;
  return <div aria-hidden data-testid="night-overlay" className="pointer-events-none fixed inset-0 z-40" style={{ background: b.warm ? "rgb(40 12 0)" : "black", opacity: Math.min(0.85, (100 - b.level) / 110) }} />;
}
