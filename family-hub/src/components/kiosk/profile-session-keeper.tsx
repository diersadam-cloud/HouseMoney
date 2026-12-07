"use client";
import { useEffect, useRef } from "react";
import { endProfileSession, touchProfileSession } from "@/modules/devices/actions";

/**
 * On a shared display with an active profile session: extends the session while the
 * person is using the screen, and returns to the shared dashboard (ending the session)
 * after a short idle period so the next person never inherits someone's access.
 */
export function ProfileSessionKeeper({ idleMinutes = 3 }: { idleMinutes?: number }) {
  const last = useRef(0);
  const lastTouch = useRef(0);
  useEffect(() => {
    last.current = lastTouch.current = Date.now();
    const leave = async () => { await endProfileSession().catch(() => undefined); window.location.replace("/display"); };
    const onActivity = () => {
      last.current = Date.now();
      if (Date.now() - lastTouch.current > 60_000) {
        lastTouch.current = Date.now();
        void touchProfileSession().then((r) => { if (!r.expiresAt) window.location.replace("/display"); }).catch(() => undefined);
      }
    };
    const evs = ["pointerdown", "keydown", "touchstart"] as const;
    evs.forEach((e) => window.addEventListener(e, onActivity, { passive: true }));
    const t = setInterval(() => { if (Date.now() - last.current > idleMinutes * 60_000) void leave(); }, 10_000);
    return () => { evs.forEach((e) => window.removeEventListener(e, onActivity)); clearInterval(t); };
  }, [idleMinutes]);
  return null;
}
