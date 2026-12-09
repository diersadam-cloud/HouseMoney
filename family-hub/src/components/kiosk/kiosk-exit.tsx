"use client";
import { useEffect, useState, useTransition } from "react";
import { Delete, LockKeyhole } from "lucide-react";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Alert } from "@/components/ui/badge";
import { authorizeKioskExit } from "@/modules/devices/actions";
import { isNativeApp, nativeDevice } from "@/lib/devices/native";

/** Android app only: an owner or administrator can leave kiosk mode with their PIN (for 30 minutes). */
export function KioskExit({ admins }: { admins: { id: string; name: string }[] }) {
  const [native, setNative] = useState(false);
  const [open, setOpen] = useState(false);
  const [who, setWho] = useState<string | null>(null);
  const [pin, setPin] = useState("");
  const [msg, setMsg] = useState<string>();
  const [unlocked, setUnlocked] = useState(false);
  const [pending, start] = useTransition();
  // eslint-disable-next-line react-hooks/set-state-in-effect -- only known after hydration
  useEffect(() => setNative(isNativeApp()), []);
  if (!native || !admins.length) return null;
  return (
    <>
      <button type="button" aria-label="Leave kiosk mode" onClick={() => setOpen(true)} className="fixed bottom-3 right-3 z-30 flex h-10 w-10 items-center justify-center rounded-full text-muted/60 hover:bg-ink/5"><LockKeyhole className="h-4 w-4" /></button>
      <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) { setWho(null); setPin(""); setMsg(undefined); } }}>
        <DialogContent title="Leave kiosk mode" description="An owner or administrator's PIN unlocks this tablet for 30 minutes.">
          {msg && <Alert tone="danger" className="mb-3">{msg}</Alert>}
          {unlocked ? (
            <div className="space-y-3">
              <Alert tone="ok">Unlocked for 30 minutes. Kiosk mode comes back on its own, or when an administrator saves its settings.</Alert>
              <button type="button" onClick={() => setOpen(false)} className="h-12 w-full rounded-2xl bg-accent font-semibold text-accent-ink">Done</button>
              <button type="button" onClick={() => { if (confirm("Remove Family Hub's control of this tablet? Kiosk mode stops for good and the tablet becomes a normal tablet. You can set it up again later (KIOSK_SETUP.md).")) void nativeDevice.releaseDeviceOwner().then(() => setOpen(false)); }}
                className="h-12 w-full rounded-2xl border border-danger font-semibold text-danger">Remove Device Owner from this tablet</button>
            </div>
          ) : !who ? (
            <ul className="grid grid-cols-2 gap-2">{admins.map((a) => <li key={a.id}><button type="button" onClick={() => setWho(a.id)} className="h-14 w-full rounded-2xl border border-line bg-card font-semibold hover:border-accent">{a.name}</button></li>)}</ul>
          ) : (
            <div className="space-y-3">
              <p className="text-center font-mono text-3xl tracking-[0.4em]" aria-label={`${pin.length} digits entered`}>{"•".repeat(pin.length) || " "}</p>
              <div className="grid grid-cols-3 gap-2">
                {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((k) => <button key={k} type="button" onClick={() => setPin((p) => (p + k).slice(0, 8))} className="h-14 rounded-2xl border border-line bg-card text-2xl font-semibold">{k}</button>)}
                <button type="button" aria-label="Delete" onClick={() => setPin((p) => p.slice(0, -1))} className="flex h-14 items-center justify-center rounded-2xl border border-line bg-card"><Delete className="h-6 w-6" /></button>
                <button type="button" onClick={() => setPin((p) => (p + "0").slice(0, 8))} className="h-14 rounded-2xl border border-line bg-card text-2xl font-semibold">0</button>
                <button type="button" disabled={pin.length < 4 || pending} onClick={() => start(async () => {
                  const r = await authorizeKioskExit(who, pin);
                  if (r.error) { setMsg(r.error); setPin(""); return; }
                  await nativeDevice.exitKiosk();
                  setUnlocked(true);
                })} className="h-14 rounded-2xl bg-accent text-lg font-semibold text-accent-ink disabled:opacity-50">Unlock</button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
