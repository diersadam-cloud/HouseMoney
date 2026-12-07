"use client";
import { useEffect, useState } from "react";
import { fmtDay } from "@/lib/format";

export function ClockFace({ tz, h24, initial }: { tz: string; h24: boolean; initial: string }) {
  const [now, setNow] = useState(() => new Date(initial));
  useEffect(() => {
    const tick = () => setNow(new Date());
    tick();
    const id = setInterval(tick, 1000 * 15);
    return () => clearInterval(id);
  }, []);
  const time = now.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", hour12: !h24, timeZone: tz });
  const [hm, ampm] = time.split(" ");
  return (
    <div className="px-6 py-4">
      <p className="font-display text-[clamp(3rem,7vw,6.5rem)] font-medium leading-none tabular">
        {hm}
        {ampm && <span className="ml-2 align-top text-[0.35em] font-sans font-semibold opacity-80">{ampm}</span>}
      </p>
      <p className="mt-2 text-xl font-medium opacity-90">{fmtDay(now, tz)}</p>
    </div>
  );
}
