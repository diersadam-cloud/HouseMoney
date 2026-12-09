"use client";
import { useEffect, useState } from "react";

const COLORS = ["#d9822b", "#5f7254", "#3a5f86", "#b03a2e", "#a3780f", "#7a4fa0"];

/** Lightweight CSS confetti. Skipped entirely for people who prefer reduced motion. */
export function Confetti({ pieces = 80, onDone }: { pieces?: number; onDone?: () => void }) {
  const [bits] = useState(() => Array.from({ length: pieces }, (_, i) => ({
    left: Math.random() * 100, delay: Math.random() * 0.8, dur: 2.4 + Math.random() * 1.8, size: 6 + Math.random() * 8,
    color: COLORS[i % COLORS.length]!, rot: Math.random() * 360, drift: (Math.random() - 0.5) * 30,
  })));
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read a media query once on mount
    setReduced(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    const t = setTimeout(() => onDone?.(), 4500);
    return () => clearTimeout(t);
  }, [onDone]);
  if (reduced) return null;
  return (
    <div aria-hidden data-testid="confetti" className="pointer-events-none fixed inset-0 z-[70] overflow-hidden">
      {bits.map((b, i) => (
        <span key={i} className="fh-confetti absolute top-[-5%] block rounded-sm"
          style={{ left: `${b.left}%`, width: b.size, height: b.size * 0.45, background: b.color, animationDelay: `${b.delay}s`, animationDuration: `${b.dur}s`, ["--rot" as string]: `${b.rot}deg`, ["--drift" as string]: `${b.drift}vw` }} />
      ))}
    </div>
  );
}

/** Fires confetti once per key per day on this screen (e.g. "all chores done"). */
export function useOncePerDay(key: string, when: boolean, today: string) {
  const [fire, setFire] = useState(false);
  useEffect(() => {
    if (!when) return;
    const k = `fh-celebrated:${key}:${today}`;
    if (localStorage.getItem(k) === "1") return;
    localStorage.setItem(k, "1");
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-shot celebration
    setFire(true);
  }, [key, when, today]);
  return [fire, () => setFire(false)] as const;
}
